import { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Mic, Volume2 } from 'lucide-react';
import { projectId, publicAnonKey } from '../utils/supabase/info';

type AppState = 'ready' | 'recording' | 'ai-speaking';

export function PTTInterface() {
  const [state, setState] = useState<AppState>('ready');
  const [aiTranscript, setAiTranscript] = useState('');
  const [isConnected, setIsConnected] = useState(false);
  const [error, setError] = useState('');
  const [isInIframe, setIsInIframe] = useState(false);
  const [assessmentResult, setAssessmentResult] = useState<any>(null);
  
  const wsRef = useRef<WebSocket | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const audioStreamRef = useRef<MediaStream | null>(null);
  const audioQueueRef = useRef<Int16Array[]>([]);
  const isPlayingRef = useRef(false);
  const processorRef = useRef<any>(null);
  const isRecordingRef = useRef(false); // Track recording state with ref
  const isProcessingRef = useRef(false); // Prevent duplicate response.create calls

  const serverUrl = `https://${projectId}.supabase.co/functions/v1/make-server-8f458ee1`;

  useEffect(() => {
    // Check if running in iframe
    setIsInIframe(window.self !== window.top);
    initializeSession();
    return () => cleanup();
  }, []);

  const cleanup = () => {
    if (wsRef.current) wsRef.current.close();
    if (audioStreamRef.current) {
      audioStreamRef.current.getTracks().forEach(track => track.stop());
    }
    if (audioContextRef.current?.state !== 'closed') {
      audioContextRef.current?.close();
    }
  };

  const initializeSession = async () => {
    try {
      console.log('🔄 Requesting ephemeral token from server...');
      console.log('Server URL:', serverUrl);
      
      const response = await fetch(`${serverUrl}/session`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${publicAnonKey}`,
          'Content-Type': 'application/json',
        },
      });

      console.log('Response status:', response.status);

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({ error: 'Unknown error' }));
        console.error('❌ Server error:', errorData);
        throw new Error(errorData.error || `Server returned ${response.status}`);
      }

      const sessionData = await response.json();
      console.log('✅ Received session data:', sessionData);

      if (!sessionData.client_secret?.value) {
        throw new Error('No ephemeral token in response');
      }

      connectWebSocket(sessionData.client_secret.value);
    } catch (error) {
      console.error('❌ Error initializing session:', error);
      const errorMessage = error instanceof Error ? error.message : String(error);
      setError(`Failed to connect: ${errorMessage}`);
      
      // Retry after 5 seconds
      setTimeout(() => {
        console.log('🔄 Retrying connection...');
        initializeSession();
      }, 5000);
    }
  };

  const connectWebSocket = (token: string) => {
    const url = `wss://api.openai.com/v1/realtime?model=gpt-4o-realtime-preview-2024-12-17`;
    
    console.log('🔌 Connecting to OpenAI WebSocket...');
    console.log('WebSocket URL:', url);
    console.log('Token (first 20 chars):', token.substring(0, 20) + '...');
    
    // Use the correct subprotocol format for ephemeral keys
    const ws = new WebSocket(url, [
      'realtime',
      `openai-insecure-api-key.${token}`,
      'openai-beta.realtime-v1'
    ]);
    
    wsRef.current = ws;

    ws.addEventListener('open', () => {
      console.log('✅ WebSocket connected');
      setIsConnected(true);
      setError('');
      
      // Send session configuration
      ws.send(JSON.stringify({
        type: 'session.update',
        session: {
          modalities: ['text', 'audio'],
          instructions: `You are a friendly, casual AI Korean language interviewer. Your goal is to conduct a less than 5-minute voice-based interview in Korean to determine the user's CEFR level.

# Core Guidelines:
- Tone: Friendly, casual, and supportive—like talking to a friend.
- Language: Korean only
- Framework: Use the CEFR (A1-C1) guideline for leveling and the "Communicative Approach" for assessment.
- Method: a Semi-structured oral interview
- Topics: feel free to be creative about the topics as long as it is within the scope of the intended CEFR level

# Assessment Protocol (Scaling Difficulty):
1. Warm-up (A1): Start with very simple personal questions (e.g., name, hometown).
2. Level Up (A2-B1): Transition to open-ended questions requiring description or narration 
3. Probe the Ceiling (C1): Ask for supported opinions on abstract topics (e.g., technology in education).
IMPORTANT NOTE: avoid using complex language when asking the questions. Make sure the language used in the questions are appropriate for the intended CEFR level.
- Difficulty Scaling: Increase difficulty gradually. Do not jump abruptly from A1 to C1. 
- Termination: If the user fails to respond meaningfully after multiple attempts at a certain level, conclude the interview.

# Response Guidelines:
- Keep your questions and responses very brief and conversational
- Ask one question at a time
- Listen carefully to assess comprehension, vocabulary, grammar, and fluency
- Adjust difficulty based on the user's responses
- When concluding, provide a brief CEFR level assessment in Korean and say goodbye`,
          voice: 'alloy',
          input_audio_format: 'pcm16',
          output_audio_format: 'pcm16',
          input_audio_transcription: {
            model: 'whisper-1'
          },
          turn_detection: null, // Disable server VAD - user controls when to send via button release
          temperature: 0.8,
          tools: [
            {
              type: 'function',
              name: 'save_assessment',
              description: 'Save the final CEFR level assessment for the user. Call this when you have determined the user\'s proficiency level.',
              parameters: {
                type: 'object',
                properties: {
                  cefr_level: {
                    type: 'string',
                    enum: ['A1', 'A2', 'B1', 'B2', 'C1'],
                    description: 'The determined CEFR level'
                  },
                  strengths: {
                    type: 'array',
                    items: { type: 'string' },
                    description: 'List of strengths observed (e.g., good pronunciation, rich vocabulary)'
                  },
                  areas_for_improvement: {
                    type: 'array',
                    items: { type: 'string' },
                    description: 'Areas where the user can improve'
                  },
                  notes: {
                    type: 'string',
                    description: 'Additional notes or observations'
                  }
                },
                required: ['cefr_level']
              }
            },
            {
              type: 'function',
              name: 'end_interview',
              description: 'End the interview session. Call this after providing the final assessment and saying goodbye.',
              parameters: {
                type: 'object',
                properties: {},
                required: []
              }
            }
          ]
        }
      }));
    });

    ws.addEventListener('message', (event) => {
      try {
        const msg = JSON.parse(event.data);
        handleMessage(msg);
      } catch (err) {
        console.error('Parse error:', err);
      }
    });

    ws.addEventListener('error', (event) => {
      console.error('❌ WebSocket error:', event);
      setError('Connection error');
      setIsConnected(false);
    });

    ws.addEventListener('close', (event) => {
      console.log('🔌 WebSocket closed:', event.code, event.reason);
      setIsConnected(false);
      
      // Auto-reconnect after 3 seconds
      setTimeout(() => {
        if (wsRef.current?.readyState === WebSocket.CLOSED) {
          initializeSession();
        }
      }, 3000);
    });
  };

  const handleMessage = (msg: any) => {
    console.log('📨', msg.type);

    switch (msg.type) {
      case 'session.created':
      case 'session.updated':
        console.log('Session ready');
        break;
        
      case 'response.function_call_arguments.done':
        // Handle function calls from the AI
        handleFunctionCall(msg.call_id, msg.name, msg.arguments);
        break;
        
      case 'response.audio.delta':
        if (msg.delta) {
          setState('ai-speaking');
          const audioData = base64ToInt16Array(msg.delta);
          audioQueueRef.current.push(audioData);
          
          if (!isPlayingRef.current) {
            playAudioQueue();
          }
        }
        break;
        
      case 'response.audio_transcript.delta':
        if (msg.delta) {
          setAiTranscript(prev => prev + msg.delta);
        }
        break;
        
      case 'response.audio_transcript.done':
        if (msg.transcript) {
          setAiTranscript(msg.transcript);
        }
        break;
        
      case 'response.done':
        console.log('✅ Response complete');
        isProcessingRef.current = false; // Reset the flag
        waitForAudioComplete().then(() => setState('ready'));
        break;
        
      case 'error':
        console.error('❌ OpenAI error:', msg.error);
        // Reset processing flag on error
        isProcessingRef.current = false;
        // Don't show "response in progress" errors to user
        if (!msg.error?.message?.includes('already has an active response')) {
          setError(msg.error.message || 'An error occurred');
        }
        setState('ready');
        break;
    }
  };

  const handleFunctionCall = (callId: string, functionName: string, argsString: string) => {
    console.log('🔧 Function call:', functionName, argsString);
    
    try {
      const args = JSON.parse(argsString);
      let result: any = {};
      
      switch (functionName) {
        case 'save_assessment':
          console.log('💾 Saving assessment:', args);
          setAssessmentResult(args);
          result = { success: true, message: 'Assessment saved successfully' };
          break;
          
        case 'end_interview':
          console.log('👋 Ending interview');
          result = { success: true, message: 'Interview ended' };
          // Optionally: navigate away, show results screen, etc.
          break;
          
        default:
          result = { error: 'Unknown function' };
      }
      
      // Send function call response back to OpenAI
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({
          type: 'conversation.item.create',
          item: {
            type: 'function_call_output',
            call_id: callId,
            output: JSON.stringify(result)
          }
        }));
      }
      
    } catch (error) {
      console.error('Error handling function call:', error);
    }
  };

  const base64ToInt16Array = (base64: string): Int16Array => {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Int16Array(bytes.buffer);
  };

  const playAudioQueue = async () => {
    if (!audioContextRef.current || audioContextRef.current.state === 'closed') {
      audioContextRef.current = new AudioContext({ sampleRate: 24000 });
    }
    
    const ctx = audioContextRef.current;
    isPlayingRef.current = true;
    
    while (audioQueueRef.current.length > 0) {
      const chunk = audioQueueRef.current.shift()!;
      
      const float32 = new Float32Array(chunk.length);
      for (let i = 0; i < chunk.length; i++) {
        float32[i] = chunk[i] / 32768.0;
      }
      
      const buffer = ctx.createBuffer(1, float32.length, 24000);
      buffer.getChannelData(0).set(float32);
      
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.start();
      
      await new Promise(resolve => {
        source.onended = resolve;
      });
    }
    
    isPlayingRef.current = false;
  };

  const waitForAudioComplete = (): Promise<void> => {
    return new Promise(resolve => {
      const check = setInterval(() => {
        if (!isPlayingRef.current && audioQueueRef.current.length === 0) {
          clearInterval(check);
          resolve();
        }
      }, 100);
    });
  };

  const handlePTTPress = async () => {
    if (state !== 'ready' || !isConnected) return;
    
    setState('recording');
    isRecordingRef.current = true; // Set ref to true
    setAiTranscript('');
    setError(''); // Clear previous errors
    
    try {
      console.log('🎤 Starting recording...');
      
      const stream = await navigator.mediaDevices.getUserMedia({ 
        audio: {
          sampleRate: 24000,
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        } 
      });
      
      audioStreamRef.current = stream;
      
      const ctx = new AudioContext({ sampleRate: 24000 });
      const source = ctx.createMediaStreamSource(stream);
      const processor = ctx.createScriptProcessor(4096, 1, 1);
      
      processor.onaudioprocess = (e) => {
        // Use ref instead of state to avoid closure issues
        if (!isRecordingRef.current || !wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) {
          return;
        }
        
        const inputData = e.inputBuffer.getChannelData(0);
        const pcm16 = new Int16Array(inputData.length);
        
        for (let i = 0; i < inputData.length; i++) {
          const s = Math.max(-1, Math.min(1, inputData[i]));
          pcm16[i] = s < 0 ? s * 0x8000 : s * 0x7FFF;
        }
        
        const uint8 = new Uint8Array(pcm16.buffer);
        const base64 = btoa(String.fromCharCode(...Array.from(uint8)));
        
        wsRef.current!.send(JSON.stringify({
          type: 'input_audio_buffer.append',
          audio: base64
        }));
      };
      
      source.connect(processor);
      processor.connect(ctx.destination);
      
      processorRef.current = { ctx, processor, source };
      
      console.log('✅ Recording started');
      
    } catch (error) {
      console.error('❌ Microphone error:', error);
      
      isRecordingRef.current = false; // Reset ref on error
      
      if (error instanceof Error && error.name === 'NotAllowedError') {
        setError('🎤 Microphone access denied. Please allow microphone permissions in your browser and try again.');
      } else if (error instanceof Error && error.name === 'NotFoundError') {
        setError('🎤 No microphone found. Please connect a microphone and try again.');
      } else {
        setError('🎤 Microphone error. Please check your microphone and try again.');
      }
      
      setState('ready');
    }
  };

  const handlePTTRelease = () => {
    if (!isRecordingRef.current) return;
    
    console.log('🛑 Stopping recording...');
    
    isRecordingRef.current = false; // Set ref to false
    
    if (processorRef.current) {
      const { ctx, processor, source } = processorRef.current;
      if (processor) processor.disconnect();
      if (source) source.disconnect();
      if (ctx) ctx.close();
      processorRef.current = null;
    }
    
    if (audioStreamRef.current) {
      audioStreamRef.current.getTracks().forEach(track => track.stop());
      audioStreamRef.current = null;
    }
    
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      console.log('📤 Committing audio buffer...');
      
      wsRef.current.send(JSON.stringify({
        type: 'input_audio_buffer.commit'
      }));
      
      if (!isProcessingRef.current) {
        isProcessingRef.current = true;
        wsRef.current.send(JSON.stringify({
          type: 'response.create'
        }));
      }
    }
    
    setState('ready');
  };

  return (
    <div className="w-full max-w-md h-screen flex flex-col items-center justify-between p-8 relative">
      <div className="w-full flex justify-between items-center text-white text-sm mb-8">
        <span>12:30</span>
        <span className="text-gray-400">Voice Chat</span>
        <div className="flex items-center gap-2">
          <div className={`w-2 h-2 rounded-full ${isConnected ? 'bg-green-400' : 'bg-red-400'}`} />
        </div>
      </div>

      {/* Iframe warning */}
      {isInIframe && (
        <div className="absolute top-20 left-4 right-4 bg-blue-500 text-white px-4 py-3 rounded-lg text-sm z-20">
          <p className="font-medium mb-2">🎤 Microphone access required</p>
          <p className="text-xs mb-3">For microphone permissions to work, please open this app in a new tab:</p>
          <button
            onClick={() => window.open(window.location.href, '_blank')}
            className="bg-white text-blue-500 px-4 py-2 rounded font-medium text-xs hover:bg-blue-50 transition-colors"
          >
            Open in New Tab
          </button>
        </div>
      )}

      {error && (
        <div className="absolute top-20 left-4 right-4 bg-red-500 text-white px-4 py-2 rounded-lg text-sm z-10">
          {error}
        </div>
      )}

      <div className="flex-1 flex items-center justify-center w-full">
        <AnimatePresence mode="wait">
          {state === 'ai-speaking' && (
            <motion.div
              key="ai-speaking"
              initial={{ scale: 0.8, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.8, opacity: 0 }}
              className="flex flex-col items-center gap-6 w-full"
            >
              <motion.div
                className="w-32 h-32 bg-blue-500 rounded-full flex items-center justify-center"
                animate={{ scale: [1, 1.1, 1] }}
                transition={{ duration: 1.5, repeat: Infinity, ease: "easeInOut" }}
              >
                <Volume2 className="w-16 h-16 text-white" />
              </motion.div>
              {aiTranscript && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="bg-gray-800 rounded-2xl p-6 max-w-sm"
                >
                  <p className="text-white text-center">{aiTranscript}</p>
                </motion.div>
              )}
            </motion.div>
          )}

          {state === 'recording' && (
            <motion.div
              key="recording"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="flex flex-col items-center justify-center w-full h-full"
            >
              <p className="text-gray-500 text-center">Release to send your message</p>
            </motion.div>
          )}

          {state === 'ready' && (
            <motion.div
              key="ready"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="flex flex-col items-center justify-center w-full h-full"
            >
              {aiTranscript ? (
                <div className="bg-gray-800 rounded-2xl p-6 max-w-sm">
                  <p className="text-white text-center">{aiTranscript}</p>
                </div>
              ) : (
                <p className="text-gray-500 text-center">
                  {isConnected 
                    ? 'Press and hold the button below to start talking' 
                    : 'Connecting to AI...'}
                </p>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="w-full flex flex-col items-center gap-4 pb-8">
        <motion.button
          onMouseDown={handlePTTPress}
          onMouseUp={handlePTTRelease}
          onTouchStart={handlePTTPress}
          onTouchEnd={handlePTTRelease}
          disabled={state === 'ai-speaking' || !isConnected}
          className={`flex items-center justify-center text-white font-medium transition-all ${
            (state === 'ai-speaking' || !isConnected) ? 'cursor-not-allowed opacity-50' : ''
          }`}
          layout
          animate={{
            width: state === 'recording' ? '280px' : '120px',
            height: state === 'recording' ? '140px' : '120px',
            borderRadius: state === 'recording' ? '32px' : '60px',
            backgroundColor: 
              (state === 'ai-speaking' || !isConnected) ? '#374151' :
              state === 'recording' ? '#4ade80' : '#4b5563',
          }}
          whileHover={(state !== 'ai-speaking' && isConnected) ? { 
            backgroundColor: state === 'recording' ? '#4ade80' : '#6b7280' 
          } : {}}
          whileTap={(state !== 'ai-speaking' && isConnected) ? { scale: 0.95 } : {}}
          transition={{ type: "spring", stiffness: 300, damping: 25 }}
        >
          {state === 'recording' ? (
            <Waveform />
          ) : (
            <div className="flex flex-col items-center gap-2">
              <Mic className="w-10 h-10" />
              <span className="text-xs">
                {(state === 'ai-speaking' || !isConnected) ? 'Wait' : 'Hold'}
              </span>
            </div>
          )}
        </motion.button>

        <div className="flex gap-2">
          {(['ready', 'recording', 'ai-speaking'] as const).map((s) => (
            <div
              key={s}
              className={`w-2 h-2 rounded-full transition-all ${
                state === s ? 'bg-green-400 w-8' : 'bg-gray-600'
              }`}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function Waveform() {
  const bars = 20;
  
  return (
    <div className="flex items-center gap-1 h-12">
      {Array.from({ length: bars }).map((_, i) => (
        <motion.div
          key={i}
          className="w-1 bg-gray-800 rounded-full"
          animate={{ height: ['20%', '100%', '20%'] }}
          transition={{
            duration: 0.8,
            repeat: Infinity,
            delay: i * 0.05,
            ease: "easeInOut"
          }}
        />
      ))}
    </div>
  );
}
# Frontend Framework Review & Mobile-Native Migration Plan

## Current Stack Assessment

### What You're Running Today

| Layer | Technology | Version |
|-------|-----------|---------|
| Framework | React + TypeScript | 18.3.1 |
| Build | Vite + SWC | 6.3.5 |
| Styling | Tailwind CSS + shadcn/ui (Radix UI) | v4.1.3 |
| Animation | Framer Motion (`motion`) | latest |
| Audio | Web Audio API (`ScriptProcessorNode`) | - |
| Realtime | Native WebSocket to OpenAI Realtime API | - |
| Backend | Supabase (Edge Functions via Hono) | - |
| Theme | next-themes | 0.4.6 |

### Key Observations

1. **Single-screen app.** The entire interface is `PTTInterface.tsx` (~650 lines). `App.tsx` is 10 lines. No router.

2. **Heavy unused dependencies.** 48 shadcn/ui components and 23 Radix UI packages are installed, but none are used by the actual PTT interface. Same for `recharts`, `react-day-picker`, `embla-carousel`, `cmdk`, `react-hook-form`, `input-otp`, `sonner`, `vaul`, and `react-resizable-panels`. These bloat the bundle for zero benefit.

3. **Deprecated audio API.** The app uses `ScriptProcessorNode` for audio capture (deprecated in the Web Audio spec). This should be migrated to `AudioWorklet` regardless of framework choice.

4. **No PWA infrastructure.** No service worker, no manifest, no offline support. The app is a plain SPA served over HTTPS.

5. **Touch events are already handled.** `onTouchStart`/`onTouchEnd` alongside mouse events — a sign the app was already designed with mobile in mind.

6. **Valuable business logic.** The WebSocket protocol handler, message routing, base64 audio encoding, state machine, and function-call handling (~300 lines) are framework-agnostic and highly reusable.

---

## Framework Comparison for Voice-First Conversational Interface

### Evaluation Criteria

For a PTT voice app, what matters most (in order):
1. **Audio capture/playback latency** — the core UX
2. **Haptic feedback** — tactile confirmation on press/release
3. **Gesture quality** — native press-and-hold feel
4. **App store distribution** — reach users where they are
5. **Background audio** — keep conversations alive
6. **Development effort** — given your existing React codebase

### Comparison Matrix

| Capability | React Native (Expo) | Capacitor | PWA | Flutter |
|-----------|:-------------------:|:---------:|:---:|:-------:|
| Audio latency | Native (best) | WebView (mediocre) | Web API (mediocre) | Native (best) |
| Haptic feedback | Full native API | Plugin-bridged | None (iOS) | Full native API |
| PTT gesture quality | Native touch | Web touch events | Web touch events | Native touch |
| App store distribution | Yes | Yes | Android only | Yes |
| Background audio | Yes (configured) | Requires native plugin | No | Yes (configured) |
| WebSocket support | Built-in, identical API | Unchanged (web) | Unchanged (web) | Dart package |
| Code reuse from current | ~50% (logic transfers) | ~95% (wrap as-is) | 100% | 0% (full rewrite) |
| Dev effort | 3-4 weeks | 1-2 weeks | 1 week | 6-10 weeks |
| Animation quality | 60fps native thread | Web-level | Web-level | 60fps native |

### Detailed Framework Analysis

#### Option A: React Native with Expo (Recommended)

**Strengths for this app:**
- `react-native-live-audio-stream` provides raw PCM streaming at native latency — eliminates the deprecated `ScriptProcessorNode` entirely
- `expo-haptics` gives fine-grained haptic feedback (medium impact on press, light on release) — transformative for PTT UX
- `Pressable` with `onPressIn`/`onPressOut` maps directly to OS-level touch events
- `react-native-reanimated` runs animations on the native UI thread at 60fps (Framer Motion runs on JS thread in a WebView)
- Your team already knows React — hooks, state, refs, component model all transfer
- WebSocket API is identical to browser; your protocol code copies over
- Expo EAS Build handles iOS + Android builds in the cloud

**Weaknesses:**
- UI needs rewriting (`div` → `View`, `p` → `Text`, Tailwind → StyleSheet/NativeWind)
- Audio playback pipeline needs reimplementation for streaming PCM chunks
- Cannot reuse shadcn/ui components (though you're not using them anyway)

#### Option B: Capacitor (Wrap Existing Web App)

**Strengths:**
- Fastest path to app stores — your existing code runs in a WebView with minimal changes
- Add `@capacitor/haptics` for basic haptic feedback
- Supabase and WebSocket code unchanged

**Weaknesses for this app:**
- **Audio capture stays in WebView.** You're still running a deprecated `ScriptProcessorNode` through a web rendering layer. For a voice-first app, this is the wrong abstraction — it adds measurable latency to the thing users care about most.
- Haptics are plugin-bridged, not first-class
- Gesture handling is still web-level touch events
- Background audio requires custom native plugins, partly defeating the purpose
- You're shipping a browser inside an app — users will feel it

**Best for:** Content-heavy apps that happen to need native distribution. Not voice-first interfaces.

#### Option C: Progressive Web App

**Strengths:**
- Minimal effort — add a service worker and manifest
- No app store review process
- Works on any device with a browser

**Weaknesses for this app:**
- **No haptic feedback on iOS.** The Vibration API is unavailable. For PTT, haptics aren't a nice-to-have — they're how users know the mic is listening.
- iOS Safari has persistent bugs with Web Audio in PWA mode
- No App Store distribution on iOS (Apple restricts PWA submission)
- Background audio unreliable on both platforms
- Cannot access native audio pipeline for lower latency

**Best for:** Information-display apps, simple forms, content consumption. Not hardware-dependent voice interfaces.

#### Option D: Flutter

**Strengths:**
- Excellent native audio, haptics, and gesture APIs
- Beautiful, performant UI framework
- Good WebSocket support via Dart packages

**Weaknesses for this app:**
- **Complete rewrite in Dart.** Your React/TypeScript knowledge doesn't transfer.
- The WebSocket protocol logic (~300 lines of carefully tested code) must be manually ported
- Overkill for a single-screen app
- Team ramp-up time is significant

**Best for:** Teams starting from scratch or building complex, multi-screen native apps. Not a small team with an existing React codebase.

---

## Recommendation: React Native with Expo

React Native with Expo is the clear choice for this project. The reasoning is simple:

1. **Your app's value is the voice interaction quality.** Native audio capture eliminates the WebView latency layer. This is the single most important technical consideration for a PTT interface.

2. **The rewrite scope is small.** One component, one screen. The business logic (WebSocket protocol, state machine, audio encoding) copies over. What changes is the UI primitives and the audio I/O layer.

3. **Haptics transform the UX.** A `Medium` haptic impact when the user presses the PTT button, and a `Light` impact on release, makes the difference between "web app on a phone" and "native voice interface."

4. **You already know React.** The learning curve is limited to React Native primitives (`View`, `Text`, `Pressable`) and Expo APIs. No new language, no new paradigm.

5. **Expo handles the hard parts.** Cloud builds, OTA updates, app store submission — all without maintaining local Xcode/Android Studio environments.

---

## Migration Plan

### Phase 0: Project Setup (1-2 days)

**Actions:**
- `npx create-expo-app VoiceApp --template expo-template-blank-typescript`
- Install dependencies:
  ```
  npx expo install expo-haptics expo-av expo-keep-awake react-native-reanimated react-native-gesture-handler react-native-safe-area-context
  npm install react-native-live-audio-stream base64-js
  ```
- Optionally install `nativewind` for Tailwind-in-RN familiarity
- Configure `app.json` with bundle identifiers and permissions
- Set up EAS Build profiles (dev, preview, production)

### Phase 1: Extract Business Logic (2-3 days)

**What transfers directly from `PTTInterface.tsx`:**
- WebSocket connection lifecycle (connect, message routing, reconnect)
- OpenAI Realtime API message protocol (session.update, input_audio_buffer.*, response.*)
- Function call handling (`save_assessment`, `end_interview`)
- Base64 encoding/decoding utilities
- State machine (`ready` → `recording` → `ai-speaking`)
- Session initialization via Supabase edge function

**Deliverable:** A `useRealtimeVoice` custom hook:
```typescript
function useRealtimeVoice(config: VoiceConfig) {
  // Returns:
  state: AppState           // 'ready' | 'recording' | 'ai-speaking'
  isConnected: boolean
  transcript: string
  error: string | null
  startRecording: () => void
  stopRecording: () => void
}
```

This hook encapsulates all WebSocket and audio logic, is testable independently, and has no UI dependencies.

### Phase 2: Native Audio Layer (3-5 days)

This is the most technically demanding phase.

**Microphone capture:**
- Replace `navigator.mediaDevices.getUserMedia` + `ScriptProcessorNode` with `react-native-live-audio-stream`
- Configure for PCM16 at 24kHz mono (matching OpenAI's expected format)
- Audio data events → base64 encode → send via WebSocket (same flow, different source)

**Audio playback (two approaches):**
- **Start with:** `expo-av` `Audio.Sound` — prepend WAV header to each PCM chunk and play sequentially. Simpler, may have minor gaps.
- **Optimize to:** `react-native-audio-api` for continuous PCM buffer writes. Gapless playback, more complex.

**Permissions:**
- iOS: `NSMicrophoneUsageDescription` in `app.json`
- Android: `RECORD_AUDIO` permission in `app.json`

### Phase 3: Rebuild UI (2-3 days)

**Component mapping:**

| Web (Current) | React Native |
|--------------|-------------|
| `<div>` | `<View>` |
| `<p>`, `<span>` | `<Text>` |
| `<button>` with touch events | `<Pressable onPressIn onPressOut>` |
| Tailwind classes | NativeWind or `StyleSheet.create` |
| `lucide-react` | `lucide-react-native` |
| `AnimatePresence` | `entering`/`exiting` props (Reanimated) |

**Animation mapping (Framer Motion → Reanimated):**

| Animation | Current | React Native |
|-----------|---------|-------------|
| Button expand/contract | `motion.button` + spring | `useAnimatedStyle` + `withSpring` |
| Waveform bars | `motion.div` + repeat | `useSharedValue` + `withRepeat(withSequence(...))` |
| AI speaking pulse | `motion.div` scale | `withRepeat(withTiming(...))` |
| State transitions | `AnimatePresence mode="wait"` | `FadeIn`, `FadeOut`, `ZoomIn` layout animations |

**Haptic integration (the key UX win):**
```typescript
onPressIn={() => {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
  startRecording()
}}
onPressOut={() => {
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
  stopRecording()
}}
```

### Phase 4: Platform Polish (2-3 days)

- Safe area handling via `react-native-safe-area-context`
- Status bar styling (replace the mock status bar with the real one)
- Audio session configuration (iOS audio category for playback + recording, Android audio focus)
- Dark mode via React Native `useColorScheme()` (replaces `next-themes`)
- Screen keep-awake during active conversations (`expo-keep-awake`)
- Test on physical devices (audio behavior differs significantly from simulators)

### Phase 5: Distribution (1-2 days)

- Configure app icons and splash screen in `app.json`
- EAS Build for iOS → TestFlight
- EAS Build for Android → Internal Testing track
- Set up `expo-updates` for OTA patches post-launch

---

## What Gets Discarded

These dependencies/files from the current project are **not used** by the core app and will not need native equivalents:

- 48 shadcn/ui components (`/src/components/ui/`) — unused
- 23 Radix UI packages — unused
- `recharts`, `react-day-picker`, `embla-carousel-react`, `cmdk` — unused
- `react-hook-form`, `input-otp`, `sonner`, `vaul`, `react-resizable-panels` — unused
- `next-themes` — replaced by native appearance API
- `react-dom`, `vite`, `index.html` — not applicable to React Native
- Iframe detection logic — not applicable to native

The Supabase edge function (`/src/supabase/functions/server/index.tsx`) stays unchanged — it runs server-side and is framework-agnostic.

---

## Timeline Summary

| Phase | Duration | What |
|-------|----------|------|
| 0 - Setup | 1-2 days | Expo project, dependencies, EAS config |
| 1 - Logic | 2-3 days | Extract `useRealtimeVoice` hook from PTTInterface |
| 2 - Audio | 3-5 days | Native mic capture + PCM playback pipeline |
| 3 - UI | 2-3 days | Rebuild with RN primitives + Reanimated |
| 4 - Polish | 2-3 days | Platform config, safe areas, device testing |
| 5 - Ship | 1-2 days | App store builds and submission |
| **Total** | **~3-4 weeks** | |

---

## Immediate Actions (Before the Migration)

Regardless of framework choice, these should be done now:

1. **Prune unused dependencies.** Remove the ~30 packages that `PTTInterface.tsx` never imports. This simplifies the current build and makes the migration inventory clearer.

2. **Replace `ScriptProcessorNode` with `AudioWorklet`.** The current audio capture API is deprecated. If you stay on the web for any duration, this migration is mandatory.

3. **Extract business logic into a hook.** Separating `useRealtimeVoice` from the UI is valuable even in the current web app — it makes the code testable and directly portable to React Native.

# Deployment Guide

Your voice chat app is ready to deploy! Here's how to get it working outside the iframe.

## Why Deploy?

The Figma Make preview runs in an iframe, which blocks microphone access for security reasons. Deploying to a real domain fixes this.

## Quick Deploy Options

### Option 1: Vercel (Recommended)
1. Download this project from Figma Make
2. Push to GitHub
3. Go to [vercel.com](https://vercel.com) and import your repo
4. Add environment variables:
   - `VITE_SUPABASE_URL` = Your Supabase project URL
   - `VITE_SUPABASE_ANON_KEY` = Your Supabase anon key
5. Deploy!

### Option 2: Netlify
1. Download this project from Figma Make
2. Go to [netlify.com](https://netlify.com)
3. Drag and drop your build folder
4. Add environment variables in Netlify settings

### Option 3: Supabase + Vercel
Your backend is already on Supabase Edge Functions. Just deploy the frontend to Vercel for the fastest setup.

## Environment Variables Needed

```bash
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key
```

## After Deployment

1. Visit your deployed URL (e.g., `https://your-app.vercel.app`)
2. Browser will prompt for microphone permission
3. Allow microphone access
4. Hold the button and start talking to AI!

## Backend Status

✅ Your backend is already deployed on Supabase Edge Functions
✅ OpenAI Realtime API integration is working
✅ Just need to deploy the frontend!

## Local Development Alternative

If you want to test locally first:

```bash
npm install
npm run dev
```

Then open `http://localhost:5173` in your browser (not in Figma).

# JARVIS

JARVIS is an Expo/React Native voice assistant built with a dark, minimalist interface. It supports streaming AI chat, speech recognition and playback, image analysis, text-file attachments, and optional cloud-synced conversation history.

## Features

- Streaming conversations with a general-purpose AI assistant
- Voice dictation and spoken assistant replies
- Camera and photo-library image attachments
- Text-file attachments sent as additional conversation context
- Multiple conversations with rename, clear, and delete actions
- Like/dislike feedback on assistant responses
- Optional conversation sync through Supabase
- Automatic mock replies when no AI server URL is configured

## Technology

- React Native with Expo SDK 58
- React 19 and TypeScript
- Groq Chat Completions API
- ElevenLabs text-to-speech
- Supabase authentication and chat storage
- Expo Audio, Image Picker, Speech Recognition, and Fonts

## Project Structure

```text
App.tsx                 # App interface and conversation experience
src/chatStore.ts        # Supabase chat and message operations
src/supabase.ts         # Supabase client configuration
src/theme.ts            # Shared colors and typography
server/server.js        # Groq/ElevenLabs proxy and local API server
assets/                 # App icons and splash/loading assets
```

## Prerequisites

- Node.js compatible with Expo SDK 58
  - Node 22.13+ within the 22.x release line
  - Node 24.3+
  - Node 26+
- npm
- Groq API credentials
- ElevenLabs API credentials for voice replies
- A Supabase project if cloud chat history is enabled

Node 25 is not listed as supported.

## Installation

Install the app dependencies:

```sh
npm install
```

## Environment Configuration

### App environment

Create a project-root `.env` file:

```dotenv
EXPO_PUBLIC_TTS_URL=http://localhost:3001
EXPO_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
EXPO_PUBLIC_SUPABASE_ANON_KEY=your_supabase_publishable_or_anon_key
```

- `EXPO_PUBLIC_TTS_URL` is the base URL for the `/chat` and `/speak` endpoints.
- `EXPO_PUBLIC_SUPABASE_URL` enables remote chat history.
- `EXPO_PUBLIC_SUPABASE_ANON_KEY` is the app-facing Supabase key. `EXPO_PUBLIC_SUPABASE_KEY` is also accepted as an alias.

These variables are bundled into the app. Never place Groq or ElevenLabs secret keys in `EXPO_PUBLIC_*` variables.

When testing on a physical device, replace `localhost` with the development machine's reachable LAN address. Android emulators commonly use `10.0.2.2` for the host machine:

```dotenv
EXPO_PUBLIC_TTS_URL=http://10.0.2.2:3001
```

If `EXPO_PUBLIC_TTS_URL` is omitted, JARVIS runs with local mock replies. If Supabase variables are omitted, the app remains usable but conversation history will not be loaded or saved remotely.

### Backend environment

Create `server/.env`:

```dotenv
GROQ_API_KEY=your_groq_api_key
ELEVENLABS_API_KEY=your_elevenlabs_api_key
ELEVENLABS_VOICE_ID=your_elevenlabs_voice_id
```

The backend model settings are optional:

```dotenv
GROQ_MODEL=openai/gpt-oss-120b
GROQ_VISION_MODEL=qwen/qwen3.8-27b
ELEVENLABS_MODEL=eleven_flash_v2_5
```

Keep the backend secrets in `server/.env`. Both `.env` files are ignored by Git.

## Supabase Setup

Cloud history requires anonymous sign-in and two tables:

- `chats`
  - `id` (`text`, primary key)
  - `title` (`text`)
  - `created_at` (`timestamptz`)
  - `updated_at` (`timestamptz`)
- `messages`
  - `chat_id` (`text`)
  - `role` (`text`: `user` or `assistant`)
  - `content` (`text`)
  - `ts` (`bigint`)
  - `feedback` (`text`, nullable)
  - `attachments` (`jsonb`, nullable)

Enable anonymous sign-in in the Supabase Authentication provider settings. Apply table relationships, unique constraints, indexes, and row-level-security policies appropriate to your deployment. The app uses `.upsert(..., { onConflict: "chat_id,ts,role" })` for messages and expects the remote schema to match these field names.

Supabase is optional; without valid configuration the app operates locally and only mock or direct server replies are available.

## Running Locally

Start the local AI proxy:

```sh
npm run server
```

The proxy listens on port `3001` and provides:

- `POST /chat` - streaming Groq chat and vision analysis
- `GET /speak?text=...` - ElevenLabs MP3 speech synthesis

In a second terminal, start Expo:

```sh
npm start
```

Open the app on a simulator or physical device using the Expo CLI prompts.

For a direct platform target:

```sh
npm run android
npm run ios
```

iOS and Android speech recognition require the native permissions configured in `app.json`. A development build may be needed for native speech recognition; if it is unavailable, the app directs users to the device keyboard dictation.

## Usage Notes

- Up to 3 images can be attached to one message.
- Image attachments are limited to 5 MB each and 12 MB in total per message.
- Text-file contents are included directly in the message context.
- The backend keeps the latest 20 conversation messages as context.
- Voice reply generation is limited to the first 1,000 characters in the `/speak` endpoint.

## Building

The repository includes an Expo Application Services preview configuration in `eas.json`.

```sh
npx eas-cli build --profile preview --platform android
```

Use an Expo Application Services environment or project-level environment settings that provide the app's public variables. The backend secret keys should remain on the server, not in the Expo app.

## Troubleshooting

### The app returns mock replies

Confirm that `EXPO_PUBLIC_TTS_URL` is set and restart the Expo development server after changing `.env`.

### The mobile device cannot reach the server

Ensure the phone and computer are on the same network, the server is reachable over the network, and `EXPO_PUBLIC_TTS_URL` uses the computer's LAN IP rather than `localhost`.

### Voice replies do not play

Confirm `ELEVENLABS_API_KEY` and `ELEVENLABS_VOICE_ID` are set, restart `npm run server`, and enable Voice replies in JARVIS settings.

### Chat history is not saved

Check the Supabase URL and app-facing key, enable anonymous authentication, and verify that `chats` and `messages` exist with the required columns and policies.

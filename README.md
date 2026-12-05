# JARVIS

JARVIS is an Expo / React Native voice assistant with AI chat, speech input and output, and image analysis.

## Features

- Chat with a general-purpose AI assistant.
- Dictate messages and listen to assistant replies.
- Attach photos from the camera or photo library for analysis (up to 3 images per message).
- Keep separate conversations and review chat history.

## Requirements

- Node.js supported by Expo SDK 58: 22.13+ within 22.x, 24.3+, or 26+ (Node 25 is not listed as supported).
- npm.
- API credentials for Groq and ElevenLabs to use the AI backend.

## Setup

Install the app dependencies:

```sh
npm install
```

Create `server/.env` with the backend credentials:

```dotenv
GROQ_API_KEY=your_groq_api_key
ELEVENLABS_API_KEY=your_elevenlabs_api_key
ELEVENLABS_VOICE_ID=your_elevenlabs_voice_id
```

Optional backend model settings:

```dotenv
GROQ_MODEL=openai/gpt-oss-120b
GROQ_VISION_MODEL=qwen/qwen3.8-27b
ELEVENLABS_MODEL=eleven_flash_v2_5
```

Set `EXPO_PUBLIC_TTS_URL` in the project-root `.env` to the backend URL:

```dotenv
EXPO_PUBLIC_TTS_URL=http://localhost:3001
```

Use an address reachable from the device when testing on an emulator or physical device. For example, Android emulators commonly reach the development machine through `http://10.0.2.2:3001`; a physical device needs the computer's LAN IP.

Keep API credentials in `server/.env`. Do not put secret keys in the Expo `EXPO_PUBLIC_*` environment variables or commit them to source control.

## Run

Start the backend:

```sh
npm run server
```

In another terminal, start Expo:

```sh
npm start
```

You can also use `npm run android` or `npm run ios` to open the corresponding development target.

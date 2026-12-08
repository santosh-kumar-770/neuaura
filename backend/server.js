
const express = require("express");
const cors = require("cors");
const multer = require("multer");
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, ".env") });

const app = express();
const PORT = process.env.PORT || 5000;

const defaultLocalOrigins = [
  "http://localhost:5173",
  "http://localhost:4173",
];
const capacitorOrigins = [
  "capacitor://localhost",
  "https://localhost",
];
const rawAllowedOrigins = process.env.ALLOWED_ORIGINS;
const envAllowedOrigins = rawAllowedOrigins
  ? rawAllowedOrigins
      .split(",")
      .map((origin) => origin.trim().replace(/\/+$/, ""))
      .filter((origin) => origin && origin !== "*")
  : defaultLocalOrigins;

const allowedOrigins = Array.from(
  new Set([...envAllowedOrigins, ...capacitorOrigins])
);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin) {
        return callback(null, true);
      }

      const normalizedOrigin = origin.replace(/\/+$/, "");
      if (allowedOrigins.includes(normalizedOrigin)) {
        return callback(null, true);
      }

      return callback(null, false);
    },
  })
);
app.use(express.json());

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 15 * 1024 * 1024 },
});

// Health check
app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    message: "NEUAURA backend is running",
    sarvamConfigured: Boolean(process.env.SARVAM_API_KEY),
  });
});

// Speech-to-text
app.post("/api/transcribe", upload.single("audio"), async (req, res) => {
  try {
    const apiKey = process.env.SARVAM_API_KEY;

    if (!apiKey) {
      return res.status(503).json({
        success: false,
        message: "Sarvam API key is not configured.",
      });
    }

    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: "No audio file was uploaded.",
      });
    }

    const allowedLanguages = ["unknown", "en-IN", "hi-IN", "te-IN"];
    const languageCode = req.body.language_code || "unknown";

    if (!allowedLanguages.includes(languageCode)) {
      return res.status(400).json({
        success: false,
        message: "Unsupported language code.",
      });
    }

    const formData = new FormData();

    const mimeToExt = {
      "audio/webm": "webm",
      "audio/mp4": "mp4",
      "audio/m4a": "m4a",
      "audio/x-m4a": "m4a",
      "audio/aac": "aac",
      "audio/ogg": "ogg",
      "audio/wav": "wav",
      "audio/wave": "wav",
      "audio/x-wav": "wav",
      "audio/mpeg": "mp3",
      "audio/mp3": "mp3",
    };
    const extToMime = {
      webm: "audio/webm",
      mp4: "audio/mp4",
      m4a: "audio/mp4",
      aac: "audio/aac",
      ogg: "audio/ogg",
      wav: "audio/wav",
      mp3: "audio/mpeg",
    };

    const rawMime = (req.body.mime_type || req.file.mimetype || "")
      .split(";")[0]
      .trim()
      .toLowerCase();
    const origName = (req.file.originalname || "").trim();
    const origExt = origName.includes(".")
      ? origName.split(".").pop().toLowerCase()
      : "";

    let finalMime = rawMime;
    if (!finalMime || finalMime === "application/octet-stream") {
      finalMime = extToMime[origExt] || "audio/webm";
    }
    if (finalMime === "video/mp4") {
      finalMime = "audio/mp4";
    }

    const finalExt =
      origExt && extToMime[origExt] ? origExt : mimeToExt[finalMime] || "webm";
    const finalFilename =
      origName && origExt ? origName : `recording.${finalExt}`;

    const audioBlob = new Blob([req.file.buffer], {
      type: finalMime,
    });

    formData.append("file", audioBlob, finalFilename);
    formData.append("model", "saaras:v4");
    formData.append("mode", "transcribe");
    formData.append("language_code", languageCode);

    const response = await fetch(
      "https://api.sarvam.ai/speech-to-text",
      {
        method: "POST",
        headers: {
          "api-subscription-key": apiKey,
        },
        body: formData,
      }
    );

    const data = await response.json();

    if (!response.ok) {
      console.error("Sarvam STT error:", response.status, data);

      return res.status(response.status).json({
        success: false,
        message: "Sarvam speech recognition failed.",
        details: data,
      });
    }

    return res.json({
      success: true,
      transcript: data.transcript,
      languageCode: data.language_code,
      languageProbability: data.language_probability,
      requestId: data.request_id,
    });
  } catch (error) {
    console.error("Transcription error:", error);

    return res.status(500).json({
      success: false,
      message: "Something went wrong during transcription.",
    });
  }
});

// Text translation: Telugu/Hindi to English
app.post("/api/translate", async (req, res) => {
  try {
    const apiKey = process.env.SARVAM_API_KEY;

    if (!apiKey) {
      return res.status(503).json({
        success: false,
        message: "Sarvam API key is not configured.",
      });
    }

    const input =
  req.body.input ||
  req.body.text ||
  req.body.transcript;

let source_language_code =
  req.body.source_language_code ||
  req.body.sourceLanguageCode ||
  req.body.language_code;

const languageMap = {
  Telugu: "te-IN",
  Hindi: "hi-IN",
  English: "en-IN",
  te: "te-IN",
  hi: "hi-IN",
  en: "en-IN",
};

source_language_code =
  languageMap[source_language_code] || source_language_code;

    if (!input || !source_language_code) {
      return res.status(400).json({
        success: false,
        message: "Input text and source language are required.",
      });
    }

    if (!["te-IN", "hi-IN"].includes(source_language_code)) {
      return res.status(400).json({
        success: false,
        message: "Only Telugu and Hindi translation is enabled here.",
      });
    }

    if (input.length > 1000) {
      return res.status(400).json({
        success: false,
        message: "Text must be 1000 characters or fewer.",
      });
    }

    const response = await fetch("https://api.sarvam.ai/translate", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-subscription-key": apiKey,
      },
      body: JSON.stringify({
        input,
        source_language_code,
        target_language_code: "en-IN",
        model: "mayura:v1",
        mode: "modern-colloquial",
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      console.error("Sarvam translation error:", response.status, data);

      return res.status(response.status).json({
        success: false,
        message: "Sarvam translation failed.",
        details: data,
      });
    }

    return res.json({
      success: true,
      originalText: input,
      translatedText: data.translated_text,
      sourceLanguageCode: data.source_language_code,
      targetLanguageCode: "en-IN",
      requestId: data.request_id,
    });
  } catch (error) {
    console.error("Translation error:", error);

    return res.status(500).json({
      success: false,
      message: "Something went wrong during translation.",
    });
  }
});


// Text-to-speech using Sarvam Bulbul v3
app.post("/api/speak", async (req, res) => {
  try {
    const apiKey = process.env.SARVAM_API_KEY;

    if (!apiKey) {
      return res.status(503).json({
        success: false,
        message: "Sarvam API key is not configured.",
      });
    }

    const text =
  req.body.text ||
  req.body.input ||
  req.body.transcript;

    const language_code =
  req.body.language_code ||
  req.body.languageCode ||
  req.body.target_language_code;

    const allowedLanguages = [
      "en-IN",
      "hi-IN",
      "te-IN",
    ];

    if (!text || !text.trim() || !language_code) {
      return res.status(400).json({
        success: false,
        message: "Text and language code are required.",
      });
    }

    if (text.length > 2500) {
      return res.status(400).json({
        success: false,
        message: "Text must be 2500 characters or fewer.",
      });
    }

    if (!allowedLanguages.includes(language_code)) {
      return res.status(400).json({
        success: false,
        message: "Unsupported language code.",
      });
    }

    const response = await fetch(
      "https://api.sarvam.ai/text-to-speech",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "api-subscription-key": apiKey,
        },
        body: JSON.stringify({
          text: text.trim(),
          model: "bulbul:v3",
          language_code,
          output_audio_codec: "mp3",
        }),
      }
    );

    const data = await response.json();

    if (!response.ok) {
      console.error("Sarvam TTS error:", response.status, data);

      return res.status(response.status).json({
        success: false,
        message: "Sarvam text-to-speech failed.",
        details: data,
      });
    }

    if (!data.audios || !data.audios[0]) {
      throw new Error("Sarvam returned no audio.");
    }

    return res.json({
      success: true,
      audioBase64: data.audios[0],
      mimeType: "audio/mpeg",
      requestId: data.request_id,
    });

  } catch (error) {
    console.error("TTS error:", error);

    return res.status(500).json({
      success: false,
      message: "Could not generate speech.",
    });
  }
});


app.post("/api/translate-message", async (req, res) => {
  try {
    const apiKey = process.env.SARVAM_API_KEY;

    if (!apiKey) {
      return res.status(503).json({
        success: false,
        message: "Sarvam API key is not configured.",
      });
    }

    const { text, source_language_code, target_language_code } = req.body;

    const supportedLanguages = ["en-IN", "hi-IN", "te-IN"];

    if (!text?.trim() || !source_language_code || !target_language_code) {
      return res.status(400).json({
        success: false,
        message: "Text and source/target languages are required.",
      });
    }

    if (
      !supportedLanguages.includes(source_language_code) ||
      !supportedLanguages.includes(target_language_code)
    ) {
      return res.status(400).json({
        success: false,
        message: "Unsupported source or target language.",
      });
    }

    if (source_language_code === target_language_code) {
      return res.json({
        success: true,
        translatedText: text,
        sourceLanguageCode: source_language_code,
        targetLanguageCode: target_language_code,
      });
    }

    const response = await fetch("https://api.sarvam.ai/translate", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-subscription-key": apiKey,
      },
      body: JSON.stringify({
        input: text.trim(),
        source_language_code,
        target_language_code,
        model: "mayura:v1",
        mode: "modern-colloquial",
      }),
    });

    const data = await response.json();

    if (!response.ok) {
      console.error("Sarvam message translation error:", response.status, data);

      return res.status(response.status).json({
        success: false,
        message: "Message translation failed.",
        details: data,
      });
    }

    return res.json({
      success: true,
      originalText: text,
      translatedText: data.translated_text,
      sourceLanguageCode: source_language_code,
      targetLanguageCode: target_language_code,
    });

  } catch (error) {
    console.error("Message translation error:", error);

    return res.status(500).json({
      success: false,
      message: "Could not translate the message.",
    });
  }
});


app.listen(PORT, () => {
  console.log(`NEUAURA backend running at http://localhost:${PORT}`);
});

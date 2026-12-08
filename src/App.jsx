
import { useEffect, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import "./App.css";

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "")
  .trim()
  .replace(/\/+$/, "");

function getApiBaseUrl() {
  if (!API_BASE_URL) {
    throw new Error(
      "Backend URL is not configured (VITE_API_BASE_URL is missing). Set VITE_API_BASE_URL at build time before using voice or translation features."
    );
  }
  return API_BASE_URL;
}

function isNativeCapacitorApp() {
  try {
    return (
      typeof Capacitor !== "undefined" &&
      typeof Capacitor.isNativePlatform === "function" &&
      Capacitor.isNativePlatform()
    );
  } catch {
    return false;
  }
}

function getPlatformName() {
  if (!isNativeCapacitorApp()) return "web";
  try {
    return Capacitor.getPlatform();
  } catch {
    return "web";
  }
}

function getMicrophoneDeniedMessage() {
  const platform = getPlatformName();
  if (platform === "android") {
    return "Microphone permission was denied. Open phone Settings → Apps → NEUAURA → Permissions → Microphone and choose Allow, or type your message below.";
  }
  if (platform === "ios") {
    return "Microphone permission was denied. Open iPhone Settings → NEUAURA → Microphone and enable access, or type your message below.";
  }
  return "Microphone permission was denied. Allow microphone access in your browser site settings and try again, or type your message below.";
}

const MIME_TO_EXTENSION = {
  "audio/mp4": "mp4",
  "audio/m4a": "m4a",
  "audio/x-m4a": "m4a",
  "audio/webm": "webm",
  "audio/ogg": "ogg",
  "audio/aac": "aac",
  "audio/wav": "wav",
  "audio/wave": "wav",
  "audio/x-wav": "wav",
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
};

function getPreferredRecorderMimeType() {
  if (
    typeof MediaRecorder === "undefined" ||
    typeof MediaRecorder.isTypeSupported !== "function"
  ) {
    return "";
  }

  const candidates = isNativeCapacitorApp() && getPlatformName() === "ios"
    ? [
        "audio/mp4;codecs=mp4a.40.2",
        "audio/mp4",
        "audio/aac",
        "audio/webm;codecs=opus",
        "audio/webm",
      ]
    : [
        "audio/webm;codecs=opus",
        "audio/webm",
        "audio/mp4;codecs=mp4a.40.2",
        "audio/mp4",
        "audio/ogg;codecs=opus",
        "audio/aac",
      ];

  return candidates.find((type) => MediaRecorder.isTypeSupported(type)) || "";
}

function resolveAudioUploadMeta(recorderMimeType, selectedMimeType, chunks) {
  const chunkType = chunks?.find((chunk) => chunk?.type)?.type || "";
  const rawMime = (recorderMimeType || selectedMimeType || chunkType || "")
    .split(";")[0]
    .trim()
    .toLowerCase();

  let mimeType = rawMime;
  if (mimeType === "video/mp4") {
    mimeType = "audio/mp4";
  }

  if (!mimeType || !MIME_TO_EXTENSION[mimeType]) {
    mimeType =
      typeof MediaRecorder !== "undefined" &&
      typeof MediaRecorder.isTypeSupported === "function" &&
      MediaRecorder.isTypeSupported("audio/mp4") &&
      !MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/mp4"
        : "audio/webm";
  }

  return {
    mimeType,
    extension: MIME_TO_EXTENSION[mimeType] || "webm",
  };
}

async function requestMicrophoneStream() {
  if (!navigator.mediaDevices?.getUserMedia || typeof window.MediaRecorder === "undefined") {
    throw new Error(
      "Audio recording is not supported on this device/browser. You can still type messages below."
    );
  }

  if (navigator.permissions?.query) {
    try {
      const status = await navigator.permissions.query({ name: "microphone" });
      if (status?.state === "denied") {
        throw new Error(getMicrophoneDeniedMessage());
      }
    } catch (permError) {
      if (permError?.message === getMicrophoneDeniedMessage()) {
        throw permError;
      }
      // Some mobile WebViews throw on permissions.query({ name: 'microphone' }); fall back to getUserMedia.
    }
  }

  try {
    return await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (error) {
    if (
      error?.name === "NotAllowedError" ||
      error?.name === "PermissionDeniedError" ||
      /permission|denied/i.test(error?.message || "")
    ) {
      throw new Error(getMicrophoneDeniedMessage(), { cause: error });
    }
    throw new Error(
      "Could not start microphone recording. Check that a microphone is available and try again, or type your message below.",
      { cause: error }
    );
  }
}


const sampleMenu = [
  { name: "Idli", price: 40, aliases: ["idli", "idlis"] },
  { name: "Plain Dosa", price: 50, aliases: ["plain dosa", "plain dosas", "dosa", "dosas"] },
  { name: "Masala Dosa", price: 70, aliases: ["masala dosa", "masala dosas"] },
  { name: "Onion Dosa", price: 70, aliases: ["onion dosa", "onion dosas"] },
  { name: "Mysore Dosa", price: 80, aliases: ["mysore dosa", "mysore dosas"] },
  { name: "Vada", price: 40, aliases: ["vada", "vadas"] },
  { name: "South Indian Meals", price: 100, aliases: ["south indian meals", "south indian meal", "meals", "meal"] },
  { name: "Veg Biryani", price: 120, aliases: ["veg biryani", "vegetable biryani"] },
  { name: "Curd Rice", price: 60, aliases: ["curd rice"] },
  { name: "Tomato Rice", price: 70, aliases: ["tomato rice"] },
  { name: "Water Bottle", price: 20, aliases: ["water bottle", "bottle of water", "water"] },
  { name: "Tea", price: 15, aliases: ["tea", "teas", "chai"] },
  { name: "Coffee", price: 25, aliases: ["coffee", "coffees", "filter coffee"] },
];

const numberWords = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5,
  six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
};

function extractMenuItems(message) {
  const text = message.toLowerCase().replace(/[’']/g, "");
  const aliases = sampleMenu
    .flatMap((menuItem) => menuItem.aliases.map((alias) => ({ alias, menuItem })))
    .sort((a, b) => b.alias.length - a.alias.length);

  const matches = [];
  for (const entry of aliases) {
    const escaped = entry.alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = new RegExp(`\\b${escaped}\\b`, "g");
    let match;
    while ((match = regex.exec(text)) !== null) {
      const overlaps = matches.some(
        (found) => match.index < found.end && match.index + match[0].length > found.start
      );
      if (!overlaps) {
        matches.push({
          start: match.index,
          end: match.index + match[0].length,
          menuItem: entry.menuItem,
        });
      }
    }
  }

  matches.sort((a, b) => a.start - b.start);
  const extracted = matches.map((match, index) => {
    const before = text.slice(Math.max(0, match.start - 35), match.start);
    const quantityMatch = before.match(
      /(?:\b(a|an|one|two|three|four|five|six|seven|eight|nine|ten|\d+)\b)(?:\s+(?:plate|plates|glass|glasses|bottle|bottles|piece|pieces|serving|servings|of))*\s*$/i
    );
    const quantityToken = quantityMatch?.[1]?.toLowerCase();
    const quantity = quantityToken
      ? (numberWords[quantityToken] ?? Number(quantityToken) ?? 1)
      : 1;

    const nextStart = matches[index + 1]?.start ?? text.length;
    const followingText = text.slice(match.end, nextStart);
    const customizationMatches = followingText.match(
      /\b(?:without|no|extra|less|more|mild|spicy|not too|well done)\b[^,.;!?]*/gi
    );
    let customization = customizationMatches
      ? customizationMatches.join("; ").trim()
      : "";
    if (customization && /\bone\s+(?:without|no|extra|less|more)\b/i.test(followingText)) {
      customization = `One ${customization}`;
    }

    return {
      name: match.menuItem.name,
      price: match.menuItem.price,
      quantity: Math.max(1, quantity),
      customization,
    };
  });

  return { items: extracted, matches: matches.length };
}

const initialOrder = {
  table: "Table 05",
  customerLanguage: "Hindi",
  waiterLanguage: "Telugu",
  originalMessage: "",
  items: [],
  specialInstructions: "",
};

const initialTables = [
  { id: "Table 01", status: "Available" },
  { id: "Table 02", status: "Occupied" },
  { id: "Table 03", status: "Occupied" },
  { id: "Table 04", status: "Available" },
  { id: "Table 05", status: "Occupied" },
  { id: "Table 06", status: "Available" },
];

const statuses = ["NEW", "ACCEPTED", "PREPARING", "READY", "SERVED"];

function App() {
  const [activeTab, setActiveTab] = useState("waiter");
  const [tables, setTables] = useState(initialTables);
  const [draft, setDraft] = useState(initialOrder);
  const [orders, setOrders] = useState([]);
  const [feedback, setFeedback] = useState([]);
  const [rating, setRating] = useState("5");
  const [feedbackText, setFeedbackText] = useState("");
  const [feedbackLanguage, setFeedbackLanguage] = useState("te-IN");
const [feedbackTranscript, setFeedbackTranscript] = useState("");
const [feedbackTranslation, setFeedbackTranslation] = useState("");
const [isFeedbackRecording, setIsFeedbackRecording] = useState(false);
const [isFeedbackProcessing, setIsFeedbackProcessing] = useState(false);
const [feedbackError, setFeedbackError] = useState("");

const feedbackRecorderRef = useRef(null);
const feedbackChunksRef = useRef([]);
const feedbackStreamRef = useRef(null);  
const [feedbackTable, setFeedbackTable] = useState("Table 05");
  const [feedbackCategory, setFeedbackCategory] = useState("Overall experience");
  const [speaker, setSpeaker] = useState("Customer");
  const [conversationInput, setConversationInput] = useState("");
  const [conversation, setConversation] = useState([]);
  const [extractionNotice, setExtractionNotice] = useState("");
  const [isRecording, setIsRecording] = useState(false);
  const [recordingError, setRecordingError] = useState("");
  const [recordedAudioUrl, setRecordedAudioUrl] = useState("");
  const [recordedAudioSpeaker, setRecordedAudioSpeaker] = useState("");
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [transcriptionError, setTranscriptionError] = useState("");
  const [transcriptionStatus, setTranscriptionStatus] = useState("");
  const mediaRecorderRef = useRef(null);
  const mediaStreamRef = useRef(null);
  const audioChunksRef = useRef([]);
  const recordingSpeakerRef = useRef("Customer");
  const audioPlayerRef = useRef(null);
  useEffect(() => {
    return () => {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        mediaRecorderRef.current.stop();
      }
      mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
      if (recordedAudioUrl) URL.revokeObjectURL(recordedAudioUrl);
    };
  }, [recordedAudioUrl]);
  const updateDraft = (field, value) => {
    setDraft((current) => ({ ...current, [field]: value }));
  };

  const updateItem = (id, field, value) => {
    setDraft((current) => ({
      ...current,
      items: current.items.map((item) =>
        item.id === id ? { ...item, [field]: value } : item
      ),
    }));
  };

  const addItem = () => {
    setDraft((current) => ({
      ...current,
      items: [
        ...current.items,
        {
          id: Date.now(),
          name: "",
          quantity: 1,
          price: 0,
          customization: "",
        },
      ],
    }));
  };

  const removeItem = (id) => {
    setDraft((current) => ({
      ...current,
      items: current.items.filter((item) => item.id !== id),
    }));
  };

  const submitOrder = () => {
    if (!draft.originalMessage.trim()) {
      alert("Please enter the customer's request first.");
      return;
    }

    if (
      draft.items.length === 0 ||
      draft.items.some((item) => !item.name.trim() || item.quantity < 1)
    ) {
      alert("Please add valid order items and quantities.");
      return;
    }

    const orderId = `NEU-${Date.now().toString().slice(-6)}`;

    const newOrder = {
      ...draft,
      items: draft.items.map((item) => ({ ...item })),
      orderId,
      status: "NEW",
      delayed: false,
      createdAt: new Date().toLocaleTimeString(),
      acknowledged: false,
    };

    setOrders((current) => [newOrder, ...current]);

    setTables((current) =>
      current.map((table) =>
        table.id === draft.table
          ? { ...table, status: "Occupied" }
          : table
      )
    );

    setDraft({
      ...initialOrder,
      originalMessage: "",
      items: [],
    });

    alert(`Order ${orderId} sent to the kitchen.`);
    setActiveTab("kitchen");
  };

  const updateOrderStatus = (orderId, status) => {
    setOrders((current) =>
      current.map((order) =>
        order.orderId === orderId
          ? {
              ...order,
              status,
              acknowledged:
                order.acknowledged || status !== "NEW",
              delayed: status === "PREPARING" ? order.delayed : false,
            }
          : order
      )
    );
  };

  const toggleDelayed = (orderId) => {
    setOrders((current) =>
      current.map((order) =>
        order.orderId === orderId
          ? { ...order, delayed: !order.delayed }
          : order
      )
    );
  };

  const completeTable = (tableId) => {
    const hasUnfinishedOrders = orders.some(
      (order) =>
        order.table === tableId &&
        !["SERVED", "CANCELLED"].includes(order.status)
    );

    if (hasUnfinishedOrders) {
      alert("Complete or cancel the table's orders before closing it.");
      return;
    }

    setTables((current) =>
      current.map((table) =>
        table.id === tableId
          ? { ...table, status: "Available" }
          : table
      )
    );

    alert(`${tableId} marked available.`);
  };

  
const submitFeedback = () => {
  if (!feedbackText.trim()) {
    alert("Please enter customer feedback.");
    return;
  }

  const entry = {
    id: Date.now(),
    table: feedbackTable,
    rating: Number(rating),
    category: feedbackCategory,

    // Preserve the customer's original words
    comment: feedbackText,
    originalComment: feedbackText,
    originalLanguage: feedbackLanguage,

    // Preserve the English translation separately
    translatedComment: feedbackTranslation || "",

    createdAt: new Date().toLocaleString(),
  };

  setFeedback((current) => [entry, ...current]);

  setFeedbackText("");
  setFeedbackTranscript("");
  setFeedbackTranslation("");
  setFeedbackError("");

  alert("Thank you! Feedback recorded.");
};


  const totalOrders = orders.length;
  const servedOrders = orders.filter(
    (order) => order.status === "SERVED"
  ).length;
  const readyOrders = orders.filter(
    (order) => order.status === "READY"
  ).length;
  const activeTables = tables.filter(
    (table) => table.status === "Occupied"
  ).length;

  const currency = (amount) =>
    new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 0,
    }).format(amount);

async function playMessageAudio(messageId, audioUrl) {
  if (!audioUrl) return;

  try {
    if (audioPlayerRef.current) {
      audioPlayerRef.current.pause();
      audioPlayerRef.current.currentTime = 0;
    }

    const audio = new Audio(audioUrl);
    audio.playsInline = true;
    audioPlayerRef.current = audio;

    await audio.play();

    setConversation((previous) =>
      previous.map((item) =>
        item.id === messageId
          ? { ...item, speechBlocked: false, speechNotice: "" }
          : item
      )
    );
  } catch (playError) {
    console.warn("Audio playback requires a user tap:", playError);
    setConversation((previous) =>
      previous.map((item) =>
        item.id === messageId
          ? {
              ...item,
              speechBlocked: true,
              speechNotice:
                "Audio playback was blocked until you tap. Tap Replay audio below to listen.",
            }
          : item
      )
    );
  }
}

async function generateSpeech(text, languageCode, messageId) {
  setConversation((previous) =>
    previous.map((item) =>
      item.id === messageId
        ? { ...item, speechStatus: "generating", speechNotice: "", speechBlocked: false }
        : item
    )
  );

  try {
    const apiBase = getApiBaseUrl();

    const response = await fetch(`${apiBase}/api/speak`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text,
        language_code: languageCode,
      }),
    });

    const data = await response.json();

    if (!response.ok || !data.success || !data.audioBase64) {
      throw new Error(data.message || "Speech generation failed.");
    }

    const audioUrl = `data:${data.mimeType || "audio/mpeg"};base64,${data.audioBase64}`;

    setConversation((previous) =>
      previous.map((item) =>
        item.id === messageId
          ? {
              ...item,
              audioUrl,
              speechStatus: "ready",
            }
          : item
      )
    );

    await playMessageAudio(messageId, audioUrl);

  } catch (error) {
    console.error("NEUAURA speech generation error:", error);

    setConversation((previous) =>
      previous.map((item) =>
        item.id === messageId
          ? {
              ...item,
              speechStatus: "failed",
              speechError: error.message,
            }
          : item
      )
    );
  }
}


async function addConversationMessage(text, messageSpeaker) {
  const from =
    messageSpeaker === "Customer"
      ? draft.customerLanguage
      : draft.waiterLanguage;

  const to =
    messageSpeaker === "Customer"
      ? draft.waiterLanguage
      : draft.customerLanguage;

  const languageCodes = {
    English: "en-IN",
    Hindi: "hi-IN",
    Telugu: "te-IN",
  };

  const sourceLanguageCode = languageCodes[from] || "unknown";
  const targetLanguageCode = languageCodes[to] || "unknown";

  const messageId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  const message = {
    id: messageId,
    speaker: messageSpeaker,
    original: text,
    from,
    to,
    time: new Date().toLocaleTimeString(),

    menuTranslation:
      messageSpeaker === "Customer" && sourceLanguageCode === "en-IN"
        ? text
        : "",

    menuTranslationStatus:
      messageSpeaker !== "Customer"
        ? "not-required"
        : sourceLanguageCode === "en-IN"
          ? "complete"
          : "translating",

    communicationTranslation: "",
    communicationTranslationStatus: "translating",
    speechStatus: "waiting",
    audioUrl: "",
  };

  setConversation((previous) => [...previous, message]);

  if (messageSpeaker === "Customer") {
    setDraft((current) => ({
      ...current,
      originalMessage: current.originalMessage
        ? `${current.originalMessage}\n${text}`
        : text,
    }));
  }

  // PART A: English translation for customer menu matching.
  let englishText = text;
  let menuTranslationSuccessful = true;

  if (
    messageSpeaker === "Customer" &&
    sourceLanguageCode !== "en-IN"
  ) {
    try {
      const apiBase = getApiBaseUrl();

      const response = await fetch(`${apiBase}/api/translate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text,
          source_language_code: sourceLanguageCode,
        }),
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Menu translation failed.");
      }

      englishText = (data.translatedText || "").trim();

      if (!englishText) {
        throw new Error("Empty English translation.");
      }

      setConversation((previous) =>
        previous.map((item) =>
          item.id === messageId
            ? {
                ...item,
                menuTranslation: englishText,
                menuTranslationStatus: "complete",
              }
            : item
        )
      );

    } catch (error) {
      menuTranslationSuccessful = false;

      setConversation((previous) =>
        previous.map((item) =>
          item.id === messageId
            ? {
                ...item,
                menuTranslationStatus: "failed",
                menuTranslationError: error.message,
              }
            : item
        )
      );

      setExtractionNotice(
        "Menu translation failed. Please review or enter order items manually."
      );
    }
  }

  // PART B: Menu extraction using English text.
  if (
    messageSpeaker === "Customer" &&
    menuTranslationSuccessful
  ) {
    const result = extractMenuItems(englishText);

    if (result.items.length > 0) {
      setDraft((current) => {
        const nextItems = [...current.items];

        result.items.forEach((found) => {
          const existing = nextItems.find(
            (item) =>
              item.name === found.name &&
              (item.customization || "") === found.customization
          );

          if (existing) {
            existing.quantity += found.quantity;
          } else {
            nextItems.push({
              id: `${Date.now()}-${nextItems.length}-${found.name}`,
              name: found.name,
              quantity: found.quantity,
              price: found.price,
              customization: found.customization,
            });
          }
        });

        return { ...current, items: nextItems };
      });

      setExtractionNotice(
        `Added ${result.items.length} menu match(es). Please review the draft.`
      );
    } else {
      setExtractionNotice(
        "No sample-menu item recognized. Please clarify or add items manually."
      );
    }
  }

  // PART C: Translate for the other person.
  let communicationText = text;

  try {
    if (sourceLanguageCode !== targetLanguageCode) {
      const apiBase = getApiBaseUrl();

      const response = await fetch(
        `${apiBase}/api/translate-message`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            text,
            source_language_code: sourceLanguageCode,
            target_language_code: targetLanguageCode,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.message || "Communication translation failed.");
      }

      communicationText = (data.translatedText || "").trim();

      if (!communicationText) {
        throw new Error("Empty communication translation.");
      }
    }

    setConversation((previous) =>
      previous.map((item) =>
        item.id === messageId
          ? {
              ...item,
              communicationTranslation: communicationText,
              communicationTranslationStatus: "complete",
            }
          : item
      )
    );

    // PART D: Generate and play translated audio.
    await generateSpeech(
      communicationText,
      targetLanguageCode,
      messageId
    );

  } catch (error) {
    console.error("Communication translation error:", error);

    setConversation((previous) =>
      previous.map((item) =>
        item.id === messageId
          ? {
              ...item,
              communicationTranslationStatus: "failed",
              communicationTranslationError: error.message,
              speechStatus: "waiting",
            }
          : item
      )
    );
  }
}


async function transcribeAudio(audioBlob, recordingSpeaker, audioMeta) {
  setIsTranscribing(true);
  setTranscriptionError("");

  const language =
    recordingSpeaker === "Customer"
      ? draft.customerLanguage
      : draft.waiterLanguage;

  const languageCodes = {
    English: "en-IN",
    Hindi: "hi-IN",
    Telugu: "te-IN",
  };

  try {
    const { mimeType, extension } = audioMeta || resolveAudioUploadMeta(audioBlob.type, "", []);
    const formData = new FormData();
    formData.append("audio", audioBlob, `neuaura-recording.${extension}`);
    formData.append("mime_type", mimeType);
    formData.append("language_code", languageCodes[language] || "unknown");

    const apiBase = getApiBaseUrl();
    const response = await fetch(`${apiBase}/api/transcribe`, {
      method: "POST",
      body: formData,
    });

    const data = await response.json();

    if (!response.ok || !data.success) {
      throw new Error(data.message || "Speech transcription failed.");
    }

    const transcript = (data.transcript || "").trim();
    if (!transcript) {
      throw new Error("Sarvam returned an empty transcript. Please record again.");
    }

    addConversationMessage(transcript, recordingSpeaker);
    setTranscriptionStatus(
      `Transcription complete · ${recordingSpeaker} · ${data.languageCode || language}`
    );
  } catch (error) {
    console.error("NEUAURA transcription error:", error);
    setTranscriptionError(
      error.message || "Could not transcribe this recording. Please try again."
    );
  } finally {
    setIsTranscribing(false);
  }
}

const startFeedbackRecording = async () => {
  try {
    setFeedbackError("");
    setFeedbackTranscript("");
    setFeedbackTranslation("");

    const stream = await requestMicrophoneStream();

    feedbackStreamRef.current = stream;
    feedbackChunksRef.current = [];

    const selectedMimeType = getPreferredRecorderMimeType();
    const recorder = selectedMimeType
      ? new MediaRecorder(stream, { mimeType: selectedMimeType })
      : new MediaRecorder(stream);
    feedbackRecorderRef.current = recorder;

    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) {
        feedbackChunksRef.current.push(event.data);
      }
    };

    recorder.onstop = async () => {
      try {
        setIsFeedbackRecording(false);
        setIsFeedbackProcessing(true);

        const audioMeta = resolveAudioUploadMeta(
          recorder.mimeType,
          selectedMimeType,
          feedbackChunksRef.current
        );
        const audioBlob = new Blob(feedbackChunksRef.current, {
          type: audioMeta.mimeType,
        });

        if (audioBlob.size === 0) {
          throw new Error("The feedback recording was empty. Please record again.");
        }

        const apiBase = getApiBaseUrl();
        const formData = new FormData();
        formData.append("audio", audioBlob, `feedback.${audioMeta.extension}`);
        formData.append("mime_type", audioMeta.mimeType);
        formData.append("language_code", feedbackLanguage);

        const response = await fetch(`${apiBase}/api/transcribe`, {
          method: "POST",
          body: formData,
        });

        const data = await response.json();

        if (!response.ok) {
          throw new Error(data.message || "Feedback transcription failed.");
        }

        const transcript = data.transcript || "";

        if (!transcript.trim()) {
          throw new Error("No speech was detected. Please try again.");
        }

        setFeedbackTranscript(transcript);
        setFeedbackText(transcript);

        if (feedbackLanguage === "en-IN") {
          setFeedbackTranslation(transcript);
        } else {
          const translationResponse = await fetch(
            `${apiBase}/api/translate`,
            {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
              },
              body: JSON.stringify({
                text: transcript,
                source_language_code: feedbackLanguage,
              }),
            }
          );

          const translationData = await translationResponse.json();

          if (!translationResponse.ok) {
            throw new Error(
              translationData.message || "Feedback translation failed."
            );
          }

          setFeedbackTranslation(
            translationData.translatedText ||
            translationData.translated_text ||
            ""
          );
        }
      } catch (error) {
        setFeedbackError(error.message);
      } finally {
        setIsFeedbackProcessing(false);
        feedbackStreamRef.current?.getTracks().forEach((track) => track.stop());
        feedbackStreamRef.current = null;
      }
    };

    recorder.start();
    setIsFeedbackRecording(true);
  } catch (error) {
    setFeedbackError(error.message);
    feedbackStreamRef.current?.getTracks().forEach((track) => track.stop());
    feedbackStreamRef.current = null;
    setIsFeedbackRecording(false);
  }
};

const stopFeedbackRecording = () => {
  if (
    feedbackRecorderRef.current &&
    feedbackRecorderRef.current.state === "recording"
  ) {
    feedbackRecorderRef.current.stop();
  }
};

async function startMicrophoneRecording() {
  setRecordingError("");
  setTranscriptionError("");
  setTranscriptionStatus("");

  try {
    const stream = await requestMicrophoneStream();
    mediaStreamRef.current = stream;
    audioChunksRef.current = [];
    recordingSpeakerRef.current = speaker;

    const selectedMimeType = getPreferredRecorderMimeType();
    const recorder = selectedMimeType
      ? new MediaRecorder(stream, { mimeType: selectedMimeType })
      : new MediaRecorder(stream);
    mediaRecorderRef.current = recorder;

    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) {
        audioChunksRef.current.push(event.data);
      }
    };

    recorder.onstop = async () => {
      const audioMeta = resolveAudioUploadMeta(
        recorder.mimeType,
        selectedMimeType,
        audioChunksRef.current
      );
      const audioBlob = new Blob(audioChunksRef.current, {
        type: audioMeta.mimeType,
      });
      const nextUrl = URL.createObjectURL(audioBlob);

      setRecordedAudioUrl((previousUrl) => {
        if (previousUrl) URL.revokeObjectURL(previousUrl);
        return nextUrl;
      });

      const capturedSpeaker = recordingSpeakerRef.current;
      setRecordedAudioSpeaker(capturedSpeaker);
      mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
      setIsRecording(false);

      if (audioBlob.size === 0) {
        setTranscriptionError("The recording was empty. Please record again.");
        return;
      }

      await transcribeAudio(audioBlob, capturedSpeaker, audioMeta);
    };

    recorder.start();
    setIsRecording(true);
  } catch (error) {
    setRecordingError(
      error?.message ||
        "Could not start microphone recording. Check that a microphone is available and try again, or type your message below."
    );
    mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
    mediaStreamRef.current = null;
    setIsRecording(false);
  }
}

function stopMicrophoneRecording() {
  if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
    mediaRecorderRef.current.stop();
  }
}

function sendConversationMessage() {
  const text = conversationInput.trim();

  if (!text) {
    alert("Please enter a message.");
    return;
  }

  addConversationMessage(text, speaker);
  setConversationInput("");
}

  const orderTotal = (order) =>
    order.items.reduce(
      (sum, item) => sum + item.price * item.quantity,
      0
    );

  const handleFieldFocusCapture = (event) => {
    const target = event.target;
    if (
      target instanceof HTMLElement &&
      (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT")
    ) {
      window.setTimeout(() => {
        target.scrollIntoView({ block: "nearest", behavior: "smooth" });
      }, 250);
    }
  };

  return (
    <div className="app" onFocusCapture={handleFieldFocusCapture}>
      <header className="header">
        <div className="brand">
          <div className="brand-icon">N</div>
          <div>
            <h1>NEUAURA</h1>
            <p>Restaurant communication & operations</p>
          </div>
        </div>
        <span className="demo-status">● Prototype Mode</span>
      </header>

      <main className="container">
        {!API_BASE_URL && (
          <div className="config-alert" role="alert">
            <strong>Backend URL not configured.</strong> Set{" "}
            <code>VITE_API_BASE_URL</code> at build time (or in <code>.env</code>{" "}
            for local development) so voice transcription, translation, and speech playback can reach the server.
          </div>
        )}

        <section className="welcome">
          <span className="eyebrow">RESTAURANT OPERATIONS PLATFORM</span>
          <h2>Every conversation. Every order. Every table.</h2>
          <p>
            Break language barriers and manage restaurant operations
            from one place.
          </p>
        </section>

        <nav className="navigation">
          <button
            className={activeTab === "waiter" ? "nav-button active" : "nav-button"}
            onClick={() => setActiveTab("waiter")}
          >
            🎙️ Waiter Assistant
          </button>
          <button
            className={activeTab === "kitchen" ? "nav-button active" : "nav-button"}
            onClick={() => setActiveTab("kitchen")}
          >
            🍳 Kitchen
          </button>
          <button
            className={activeTab === "management" ? "nav-button active" : "nav-button"}
            onClick={() => setActiveTab("management")}
          >
            📋 Waiter Management
          </button>
          <button
            className={activeTab === "feedback" ? "nav-button active" : "nav-button"}
            onClick={() => setActiveTab("feedback")}
          >
            ⭐ Feedback
          </button>
        </nav>

        {activeTab === "waiter" && (
          <section className="panel">
            <div className="section-heading">
              <div>
                <span className="eyebrow">VOICE-FIRST ORDERING</span>
                <h3>Waiter Assistant</h3>
                <p className="muted">
                  Select a speaker and record the conversation. API-powered translation is coming next.
                </p>
              </div>
              <span className="pill purple">Waiter mode</span>
            </div>

            <div className="form-grid">
              <div>
                <label>Restaurant table</label>
                <select
                  value={draft.table}
                  onChange={(e) => updateDraft("table", e.target.value)}
                >
                  {tables.map((table) => (
                    <option key={table.id}>{table.id}</option>
                  ))}
                </select>
              </div>
              <div>
                <label>Customer language</label>
                <select
                  value={draft.customerLanguage}
                  onChange={(e) => updateDraft("customerLanguage", e.target.value)}
                >
                  <option>Hindi</option>
                  <option>Telugu</option>
                  <option>English</option>
                </select>
              </div>
              <div>
                <label>Waiter language</label>
                <select
                  value={draft.waiterLanguage}
                  onChange={(e) => updateDraft("waiterLanguage", e.target.value)}
                >
                  <option>Telugu</option>
                  <option>Hindi</option>
                  <option>English</option>
                </select>
              </div>
            </div>

            
      
<div className="conversation">
  <div className="conversation-heading">
    <div>
      <strong>Two-way voice communication</strong>
      <p className="muted">
        Choose whose message you are entering. Microphone recording will be connected later.
      </p>
    </div>
    <span className="pill green">Sarvam STT connected</span>
  </div>

  <div className="voice-options">
    <div className={`voice-card ${speaker === "Customer" ? "selected" : ""}`}>
      <div className="voice-icon">🎙️</div>
      <h4>Customer</h4>
      <p>
        Speaks in {draft.customerLanguage}.
      </p>
      <span className="helper">
        Translates to {draft.waiterLanguage}
      </span>
      <button
        className="primary-button full"
        onClick={() => setSpeaker("Customer")}
        disabled={isRecording}
      >
        Select customer microphone
      </button>
    </div>

    <div className={`voice-card ${speaker === "Waiter" ? "selected" : ""}`}>
      <div className="voice-icon">🎤</div>
      <h4>Waiter</h4>
      <p>
        Speaks in {draft.waiterLanguage}.
      </p>
      <span className="helper">
        Translates to {draft.customerLanguage}
      </span>
      <button
        className="primary-button full"
        onClick={() => setSpeaker("Waiter")}
         disabled={isRecording}
      >
        Select waiter microphone
      </button>
    </div>
  </div>

  <div className="selected-speaker">
    <strong>Selected speaker: {speaker}</strong>
    <p className="helper">
      {speaker === "Customer"
        ? `Customer message: ${draft.customerLanguage} → ${draft.waiterLanguage}`
        : `Waiter message: ${draft.waiterLanguage} → ${draft.customerLanguage}`}
    </p>
    <span className="helper">
      Only the selected speaker microphone can record. After you stop, NEUAURA sends the recording to Sarvam for transcription.
    </span>
    <div className="voice-options">
      <button
        className="primary-button"
        onClick={isRecording ? stopMicrophoneRecording : startMicrophoneRecording}
        disabled={isTranscribing}
      >
        {isRecording ? "Stop recording" : isTranscribing ? "Transcribing…" : `Record ${speaker.toLowerCase()} audio`}
      </button>
      {isRecording && (
        <span className="pill orange" role="status">● Recording {speaker.toLowerCase()}…</span>
      )}
    </div>
    {recordingError && <p className="helper error-text" role="alert">{recordingError}</p>}
    {isTranscribing && <p className="helper" role="status">Sending {recordedAudioSpeaker.toLowerCase() || "speaker"} audio to Sarvam for transcription…</p>}
    {transcriptionStatus && <p className="helper" role="status">{transcriptionStatus}</p>}
    {transcriptionError && <p className="helper error-text" role="alert">{transcriptionError}</p>}
    {recordedAudioUrl && (
      <div className="translation-output">
        <strong>Latest audio recording · {recordedAudioSpeaker}</strong>
        <audio controls src={recordedAudioUrl} />
        <p className="helper">
          Audio preview is temporary. The transcript appears in conversation history after Sarvam processes it.
        </p>
      </div>
    )}
  </div>

  <label>{speaker}'s message (manual text testing)</label>
  <textarea
    value={conversationInput}
    onChange={(e) => setConversationInput(e.target.value)}
    placeholder={
      speaker === "Customer"
        ? "For UI testing only: enter the customer's words..."
        : "For UI testing only: enter the waiter's words..."
    }
  />

  <button
    className="primary-button full"
    onClick={sendConversationMessage}
  >
    Add message to conversation
  </button>

  <p className="helper">
    Customer messages in Telugu and Hindi are translated into English for sample-menu matching. Original transcripts are preserved; translated audio is still pending.
  </p>

  {conversation.length > 0 && (
    <div className="translation-list">
      {conversation.slice(-4).map((message) => (
        <div className="translation-card" key={message.id}>
          <span className="eyebrow">
            {message.speaker.toUpperCase()} · {message.from}
          </span>
          <p>{message.original}</p>
          <div className="translation-output">
            <span className="eyebrow">
              TRANSLATED FOR {message.to.toUpperCase()}
            </span>
            {message.communicationTranslationStatus === "translating" && (
              <p className="muted">Translating with Sarvam…</p>
            )}
            {message.communicationTranslationStatus === "complete" && (
              <p>{message.communicationTranslation}</p>
            )}
            {message.communicationTranslationStatus === "failed" && (
              <p className="error-text">
                Translation failed: {message.communicationTranslationError}
              </p>
            )}
            {message.speechStatus === "generating" && (
              <p className="helper">Generating translated audio…</p>
            )}
            {message.speechStatus === "ready" && message.audioUrl && (
              <div className="audio-replay-row">
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => playMessageAudio(message.id, message.audioUrl)}
                >
                  🔊 Replay audio ({message.to})
                </button>
              </div>
            )}
            {message.speechNotice && (
              <p className="helper error-text" role="status">
                {message.speechNotice}
              </p>
            )}
            {message.speechStatus === "failed" && (
              <p className="helper error-text">
                Audio failed: {message.speechError}
              </p>
            )}
          </div>
          {message.speaker === "Customer" && (
            <div className="translation-output">
              <span className="eyebrow">ENGLISH FOR MENU MATCHING</span>
              {message.menuTranslationStatus === "translating" && <p className="muted">Translating with Sarvam…</p>}
              {message.menuTranslationStatus === "complete" && <p>{message.menuTranslation}</p>}
              {message.menuTranslationStatus === "failed" && <p className="muted">Translation failed: {message.menuTranslationError}</p>}
            </div>
            
          )}
          <span className="helper">{message.time}</span>
        </div>
      ))}
    </div>
  )}
</div>

            <div className="order-editor">
              <div className="conversation-heading">
                <div>
                  <h4>Order ticket</h4>
                  <p className="muted">Customer messages are matched against the built-in sample menu. Review every extracted item before submission.</p>
                </div>
                <span className="pill orange">Draft</span>
              </div>

              {draft.items.map((item) => (
                <div className="item-editor" key={item.id}>
                  <div className="form-grid">
                    <div>
                      <label>Food item</label>
                      <input
                        value={item.name}
                        onChange={(e) => updateItem(item.id, "name", e.target.value)}
                        placeholder="Food name"
                      />
                    </div>
                    <div>
                      <label>Quantity</label>
                      <input
                        type="number"
                        min="1"
                        value={item.quantity}
                        onChange={(e) =>
                          updateItem(item.id, "quantity", Math.max(1, Number(e.target.value)))
                        }
                      />
                    </div>
                    <div>
                      <label>Price (₹)</label>
                      <input
                        type="number"
                        min="0"
                        value={item.price}
                        onChange={(e) =>
                          updateItem(item.id, "price", Math.max(0, Number(e.target.value)))
                        }
                      />
                    </div>
                  </div>

                  <label>Customization / special request</label>
                  <input
                    value={item.customization}
                    onChange={(e) =>
                      updateItem(item.id, "customization", e.target.value)
                    }
                    placeholder="e.g. Without onion"
                  />

                  <button
                    className="text-button danger"
                    onClick={() => removeItem(item.id)}
                  >
                    Remove item
                  </button>
                </div>
              ))}

              <button className="secondary-button" onClick={addItem}>
                + Add food item
              </button>
              {extractionNotice && (
                <div className="translation-output" role="status">
                  <strong>Menu extraction</strong>
                  <p>{extractionNotice}</p>
                </div>
              )}

              <div className="translation-output">
                <strong>Prototype sample menu</strong>
                <p className="helper">
                  {sampleMenu.map((item) => `${item.name} (${currency(item.price)})`).join(" · ")}
                </p>
                <p className="helper">
                  This is a demo menu. Items not recognized from this list are not added automatically.
                </p>
              </div>

              <label>Additional special instructions</label>
              <textarea
                value={draft.specialInstructions}
                onChange={(e) => updateDraft("specialInstructions", e.target.value)}
                placeholder="Allergies, urgency or other instructions..."
              />

              <div className="order-total">
                <span>Estimated order total</span>
                <strong>
                  {currency(
                    draft.items.reduce(
                      (sum, item) => sum + item.price * item.quantity,
                      0
                    )
                  )}
                </strong>
              </div>

              <button className="primary-button full" onClick={submitOrder}>
                Confirm order & send to kitchen →
              </button>
              <p className="helper">
                Review all items, quantities and special instructions before
                confirming. This prototype does not yet persist orders after refresh.
              </p>
            </div>

<div className="conversation-history">
  <div className="conversation-heading">
    <div>
      <h4>Conversation history</h4>
      <p className="muted">Messages entered in this session. Permanent storage will be added with the backend.</p>
    </div>
    <span className="pill">{conversation.length} messages</span>
  </div>

  {conversation.length === 0 ? (
    <p className="muted">No conversation messages yet.</p>
  ) : (
    conversation.map((message) => (
      <div className="history-message" key={message.id}>
        <div className="conversation-heading">
          <strong>{message.speaker}</strong>
          <span className="helper">{message.time}</span>
        </div>
        <p><strong>{message.from}:</strong> {message.original}</p>
        <p className="muted">
          <strong>{message.to} translation:</strong>{" "}
          {message.communicationTranslationStatus === "translating"
            ? "Translating…"
            : message.communicationTranslationStatus === "complete"
              ? message.communicationTranslation
              : message.communicationTranslationStatus === "failed"
                ? `Translation failed (${message.communicationTranslationError})`
                : "Pending."}
        </p>
        {message.speechStatus === "ready" && message.audioUrl && (
          <div className="audio-replay-row">
            <button
              type="button"
              className="secondary-button"
              onClick={() => playMessageAudio(message.id, message.audioUrl)}
            >
              🔊 Replay audio ({message.to})
            </button>
          </div>
        )}
        {message.speechNotice && (
          <p className="helper error-text" role="status">
            {message.speechNotice}
          </p>
        )}
        {message.speaker === "Customer" && (
          <p className="muted">
            <strong>English for menu matching:</strong>{" "}
            {message.menuTranslationStatus === "translating"
              ? "Translating…"
              : message.menuTranslationStatus === "complete"
                ? message.menuTranslation
                : message.menuTranslationStatus === "failed"
                  ? "Translation failed. Please clarify or add items manually."
                  : "Not required."}
          </p>
        )}
      </div>
    ))
  )}
</div>

          </section>
        )}

        {activeTab === "kitchen" && (
          <section className="panel">
            <div className="section-heading">
              <div>
                <span className="eyebrow">LIVE ORDER WORKFLOW · PROTOTYPE</span>
                <h3>Kitchen Dashboard</h3>
                <p className="muted">
                  Acknowledge incoming orders and update preparation progress.
                </p>
              </div>
              <span className="pill green">{orders.length} orders</span>
            </div>

            {orders.length === 0 ? (
              <div className="empty-state">
                <span>🍽️</span>
                <h4>No orders received</h4>
                <p>Confirmed waiter orders will appear here.</p>
                <button className="secondary-button" onClick={() => setActiveTab("waiter")}>
                  Create first order
                </button>
              </div>
            ) : (
              orders.map((order) => (
                <div className="kitchen-order" key={order.orderId}>
                  <div className="conversation-heading">
                    <div>
                      <span className="eyebrow">{order.orderId}</span>
                      <h4>{order.table}</h4>
                      <p className="muted">Received at {order.createdAt}</p>
                    </div>
                    <span className={`pill ${order.status === "READY" ? "green" : "purple"}`}>
                      {order.status}
                    </span>
                  </div>

                  {order.items.map((item) => (
                    <div className="kitchen-item" key={item.id}>
                      <div>
                        <strong>{item.name}</strong>
                        <p className="muted">
                          Qty: {item.quantity} · {item.customization || "No customization"}
                        </p>
                      </div>
                      <strong>{currency(item.price * item.quantity)}</strong>
                    </div>
                  ))}

                  {order.specialInstructions && (
                    <div className="special-note">
                      Special instructions: {order.specialInstructions}
                    </div>
                  )}

                  {order.delayed && (
                    <p className="delay-note">⚠ This order is delayed.</p>
                  )}

                  <div className="status-controls">
                    <label>Update order status</label>
                    <select
                      value={order.status}
                      onChange={(e) => updateOrderStatus(order.orderId, e.target.value)}
                    >
                      {statuses.map((status) => (
                        <option key={status}>{status}</option>
                      ))}
                      <option value="CANCELLED">CANCELLED</option>
                    </select>
                    <button
                      className="secondary-button"
                      onClick={() => toggleDelayed(order.orderId)}
                    >
                      {order.delayed ? "Remove delay flag" : "Mark as delayed"}
                    </button>
                  </div>
                </div>
              ))
            )}
          </section>
        )}

        {activeTab === "management" && (
          <section className="panel">
            <span className="eyebrow">RESTAURANT OPERATIONS</span>
            <h3>Waiter Management</h3>
            <p className="muted">Monitor tables, orders and service activity.</p>

            <div className="stats-grid">
              <div className="stat-card">
                <strong>{activeTables}</strong>
                <span>Occupied tables</span>
              </div>
              <div className="stat-card">
                <strong>{totalOrders}</strong>
                <span>Total orders</span>
              </div>
              <div className="stat-card">
                <strong>{readyOrders}</strong>
                <span>Ready to serve</span>
              </div>
              <div className="stat-card">
                <strong>{servedOrders}</strong>
                <span>Orders served</span>
              </div>

<div className="stat-card">
  <strong>{feedback.length}</strong>
  <span>Total feedback</span>
</div>

<div className="stat-card">
  <strong>
    {feedback.length > 0
      ? (
          feedback.reduce((sum, entry) => sum + Number(entry.rating), 0) /
          feedback.length
        ).toFixed(1)
      : "—"}
  </strong>
  <span>Average rating / 5</span>
</div>

<div className="stat-card">
  <strong>
    {feedback.filter((entry) => Number(entry.rating) >= 4).length}
  </strong>
  <span>Positive feedback</span>
</div>

<div className="stat-card">
  <strong>
    {feedback.filter((entry) => Number(entry.rating) <= 2).length}
  </strong>
  <span>Low ratings</span>
</div>

            </div>

<h4>Customer Feedback Analytics</h4>

<div className="feedback-analytics">
  {[
    "Overall experience",
    "Food quality",
    "Waiter service",
    "Waiting time",
    "Language assistance",
    "Other",
  ].map((category) => {
    const count = feedback.filter(
      (entry) => entry.category === category
    ).length;

    return (
      <div className="history-row" key={category}>
        <strong>{category}</strong>
        <span>{count} responses</span>
      </div>
    );
  })}
</div>

<h4>Rating Distribution</h4>

<div className="feedback-analytics">
  {[5, 4, 3, 2, 1].map((star) => {
    const count = feedback.filter(
      (entry) => Number(entry.rating) === star
    ).length;

    const percentage =
      feedback.length > 0
        ? (count / feedback.length) * 100
        : 0;

    return (
      <div className="history-row" key={star}>
        <strong>{star} ★</strong>
        <div style={{ flex: 1, margin: "0 12px" }}>
          <div
            style={{
              height: "8px",
              background: "#e5e7eb",
              borderRadius: "8px",
              overflow: "hidden",
            }}
          >
            <div
              style={{
                width: `${percentage}%`,
                height: "100%",
                background: "#f59e0b",
                borderRadius: "8px",
              }}
            />
          </div>
        </div>
        <span>{count}</span>
      </div>
    );
  })}
</div>

<h4>Recent Customer Comments</h4>

{feedback.length === 0 ? (
  <p className="muted">No customer feedback available yet.</p>
) : (
  feedback.slice(0, 5).map((entry) => (
    <div className="feedback-record" key={entry.id}>
      <div className="conversation-heading">
        <strong>{entry.table} · {entry.category}</strong>
        <span className="pill orange">{entry.rating}/5 ★</span>
      </div>

      <p>{entry.originalComment || entry.comment}</p>

      {entry.translatedComment && (
        <div className="translation-output">
          <span className="eyebrow">ENGLISH TRANSLATION</span>
          <p>{entry.translatedComment}</p>
        </div>
      )}

      <span className="helper">{entry.createdAt}</span>
    </div>
  ))
)}


            <h4>Table overview</h4>
            <div className="table-grid">
              {tables.map((table) => {
                const tableOrders = orders.filter(
                  (order) => order.table === table.id
                );
                const tableTotal = tableOrders.reduce(
                  (sum, order) => sum + orderTotal(order),
                  0
                );

                return (
                  <div className="table-card" key={table.id}>
                    <strong>{table.id}</strong>
                    <span className={`pill ${table.status === "Occupied" ? "orange" : "green"}`}>
                      {table.status}
                    </span>
                    <p>{tableOrders.length} orders</p>
                    <strong>{currency(tableTotal)}</strong>
                    {tableOrders.map((order) => (
                      <p className="helper" key={order.orderId}>
                        {order.orderId}: {order.status}
                      </p>
                    ))}
                    {table.status === "Occupied" && (
                      <button
                        className="text-button"
                        onClick={() => completeTable(table.id)}
                      >
                        Close table
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            <h4>Order history</h4>
            {orders.length === 0 ? (
              <p className="muted">No order history yet.</p>
            ) : (
              orders.map((order) => (
                <div className="history-row" key={order.orderId}>
                  <div>
                    <strong>{order.orderId}</strong>
                    <p className="muted">{order.table} · {order.createdAt}</p>
                  </div>
                  <div>
                    <strong>{currency(orderTotal(order))}</strong>
                    <p className="muted">{order.status}</p>
                  </div>
                </div>
              ))
            )}
          </section>
        )}

        {activeTab === "feedback" && (
          <section className="panel">
            <span className="eyebrow">CUSTOMER EXPERIENCE</span>
            <h3>Customer Feedback</h3>
            <p className="muted">
              Record optional customer feedback after service.
            </p>

            <div className="feedback-form">
              <label>Restaurant table</label>
              <select
                value={feedbackTable}
                onChange={(e) => setFeedbackTable(e.target.value)}
              >
                {tables.map((table) => (
                  <option key={table.id}>{table.id}</option>
                ))}
              </select>

              <label>Feedback category</label>
              <select
                value={feedbackCategory}
                onChange={(e) => setFeedbackCategory(e.target.value)}
              >
                <option>Overall experience</option>
                <option>Food quality</option>
                <option>Waiter service</option>
                <option>Waiting time</option>
                <option>Language assistance</option>
                <option>Other</option>
              </select>

              <label>Customer rating</label>
              <select
                value={rating}
                onChange={(e) => setRating(e.target.value)}
              >
                <option value="5">5 - Excellent</option>
                <option value="4">4 - Good</option>
                <option value="3">3 - Average</option>
                <option value="2">2 - Poor</option>
                <option value="1">1 - Very poor</option>
              </select>

              
<label>Customer preferred language</label>
<select
  value={feedbackLanguage}
  onChange={(e) => setFeedbackLanguage(e.target.value)}
  disabled={isFeedbackRecording || isFeedbackProcessing}
>
  <option value="te-IN">Telugu</option>
  <option value="hi-IN">Hindi</option>
  <option value="en-IN">English</option>
</select>

<div className="feedback-voice">
  <label>Voice feedback</label>

  {!isFeedbackRecording ? (
    <button
      type="button"
      className="primary-button"
      onClick={startFeedbackRecording}
      disabled={isFeedbackProcessing}
    >
      {isFeedbackProcessing ? "Processing feedback..." : "🎙️ Record feedback"}
    </button>
  ) : (
    <button
      type="button"
      className="primary-button"
      onClick={stopFeedbackRecording}
    >
      ⏹ Stop recording
    </button>
  )}

  {isFeedbackRecording && (
    <p className="helper">Recording customer feedback...</p>
  )}

  {isFeedbackProcessing && (
    <p className="helper">Transcribing and translating with Sarvam AI...</p>
  )}

  {feedbackError && (
    <p className="error-text">{feedbackError}</p>
  )}

  {feedbackTranscript && (
    <div className="translation-output">
      <span className="eyebrow">ORIGINAL FEEDBACK</span>
      <p>{feedbackTranscript}</p>
    </div>
  )}

  {feedbackTranslation && (
    <div className="translation-output">
      <span className="eyebrow">ENGLISH TRANSLATION</span>
      <p>{feedbackTranslation}</p>
    </div>
  )}
</div>
 
              <label>Customer comments</label>
              <textarea
                value={feedbackText}
                onChange={(e) => setFeedbackText(e.target.value)}
                placeholder="Record the customer's feedback in their preferred language..."
              />

              <button className="primary-button full" onClick={submitFeedback}>
                Save customer feedback
              </button>
              <p className="helper">
                Later, customers will be able to speak their feedback and
                NEUAURA will transcribe and translate it.
              </p>
            </div>

            <h4>Feedback records ({feedback.length})</h4>
            {feedback.length === 0 ? (
              <p className="muted">No feedback collected yet.</p>
            ) : (
              feedback.map((entry) => (
                <div className="feedback-record" key={entry.id}>
                  <div className="conversation-heading">
                    <strong>{entry.table} · {entry.category}</strong>
                    <span className="pill orange">{entry.rating}/5 ★</span>
                  </div>
                  <p>{entry.originalComment || entry.comment}</p>

{entry.translatedComment && (
  <div className="translation-output">
    <span className="eyebrow">ENGLISH TRANSLATION</span>
    <p>{entry.translatedComment}</p>
  </div>
)}
                  <span className="helper">{entry.createdAt}</span>
                </div>
              ))
            )}
          </section>
        )}
      </main>

      <footer>
        NEUAURA · Multilingual Restaurant Communication & Operations
      </footer>
    </div>
  );
}

export default App;

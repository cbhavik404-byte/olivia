import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  Mic,
  MicOff,
  Loader2,
  Volume2,
  VolumeX,
  Trash2,
  Camera,
  Monitor,
  CheckSquare,
  X,
  Globe,
  Lock,
  Download,
  FolderArchive,
  Wand2,
  Zap,
  Film,
  RefreshCw,
  Clock,
  Play,
  Pause,
  Notebook,
  MessageSquare,
  CloudRain,
  Sparkles,
  Rocket,
  Compass,
  Heart,
  GraduationCap,
  Brain,
  Mail,
  Newspaper,
  Sun,
  Eye,
  Link2,
  KeyRound,
  AlertTriangle,
  LayoutGrid,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import JSZip from "jszip";

import {
  getNexaResponse,
  getNexaAudio,
  resetNexaSession,
  speakNexaTextStream,
} from "./services/geminiService";
import { processCommand } from "./services/commandService";
import { LiveSessionManager } from "./services/liveService";
import { DeviceManager } from "./services/android/DeviceManager";
import { nexaMemoryStorage } from "./services/nexaMemoryStorage";
import { memoryRecallEngine } from "./services/memoryRecallEngine";
import { localSystemBridge } from "./services/localSystemBridge";
import {
  runAutonomousToolChain,
  isCompoundOrAutonomousIntent,
  PipelineStep,
  AutonomousToolHandlers,
} from "./services/autonomousChainService";
import {
  fastWebSearch,
  multiSourceIntelligenceSearch,
} from "./services/fastSearchService";
import { batteryService } from "./services/batteryService";
import { getPersonalityById } from "./personalities";
import {
  playPCM,
  stopAllPCM,
  playBirthdayMelody,
  playSingingAccompaniment,
  stopSingingAccompaniment,
  primeMobileAudioContext,
} from "./utils/audioUtils";
import { sanitizeSpeechAndFiller } from "./utils/textSanitizer";
import { isGuidanceViolation } from "./utils/safety";
import { transcribeSongFromGoogleAndYouTube } from "./services/songService";
import { conversationState } from "./services/conversationState";
import { memoryManager } from "./services/memoryManager";
import { voiceEmotionService } from "./services/voiceEmotionService";
import {
  AvatarCharacterId,
  getActiveCharacter,
  resetDefaultCharacterToRealistic,
} from "./services/customVideoService";
import {
  orchestrateMasterIntent,
  OrchestratorContext,
} from "./services/actionOrchestrator";
import { continuousScreenObserver } from "./services/continuousScreenObserver";
import { searchLiveBreakingNews } from "./services/newsIntelligenceService";
import {
  AccessStatusResponse,
  AppVisibilityMode,
  DEFAULT_OWNER_CONTACT,
  fetchAccessStatus,
  getStoredInviteToken,
  installProtectedFetchInterceptor,
  logoutAccess,
  redeemInviteToken,
} from "./services/accessService";
import {
  AppState,
  ChatMessage,
  MemeResult,
  NexaMood,
  Habit,
  PersonalityMode,
  KissAnimationType,
} from "./types";
import {
  extractMemeSearchTopic,
  isMemeSearchIntent,
  searchMemesOnline,
} from "./services/memeService";

import Visualizer from "./components/Visualizer";
import PermissionModal from "./components/PermissionModal";
import HabitTracker from "./components/HabitTracker";
import Notepad from "./components/Notepad";
import { notepadSyncService } from "./services/notepadSyncService";
import SettingsModal from "./components/SettingsModal";
import BulkWhatsAppModal from "./components/BulkWhatsAppModal";
import SoundscapePlayer, { SoundscapeType } from "./components/SoundscapePlayer";
import LeadFinderModal from "./components/LeadFinderModal";
import CreationStudioModal from "./components/CreationStudioModal";
import PersonalitySidebar from "./components/PersonalitySidebar";
import VisualStudyBoard from "./components/VisualStudyBoard";
import { CornerChatBox } from "./components/CornerChatBox";
import { MemeCard } from "./components/MemeCard";
import { DeviceBatteryIndicator } from "./components/DeviceBatteryIndicator";
import LocalSystemBridgeModal from "./components/LocalSystemBridgeModal";
import CustomVideoManagerModal from "./components/CustomVideoManagerModal";
import NexaMemoryCenterModal from "./components/NexaMemoryCenterModal";
import AccessGateModal from "./components/AccessGateModal";
import OwnerAccessModal from "./components/OwnerAccessModal";
import CognitiveBriefingsModal from "./components/CognitiveBriefingsModal";
import EmailDrafterModal from "./components/EmailDrafterModal";
import NewsIntelligenceModal from "./components/NewsIntelligenceModal";
import ScreenAuditModal from "./components/ScreenAuditModal";
import CinematicEmotionFX from "./components/CinematicEmotionFX";

function getUUID(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "msg-" + Math.random().toString(36).substring(2, 15) + "-" + Date.now();
}

const formatTime = (seconds: number) => {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  if (hrs > 0) {
    return `${hrs.toString().padStart(2, "0")}:${mins
      .toString()
      .padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
  }
  return `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
};

export default function App() {
  // Access Gate & Visibility State
  const [accessStatus, setAccessStatus] = useState<AccessStatusResponse | null>(
    null
  );
  const [isCheckingAccess, setIsCheckingAccess] = useState<boolean>(true);
  const [isProcessingAutoInvite, setIsProcessingAutoInvite] =
    useState<boolean>(false);
  const [showOwnerAccessModal, setShowOwnerAccessModal] =
    useState<boolean>(false);
  const [showUnlockGateModal, setShowUnlockGateModal] =
    useState<boolean>(false);

  const [appState, setAppState] = useState<AppState>("idle");
  const [currentMood, setCurrentMood] = useState<NexaMood>("neutral");
  const [isKissing, setIsKissing] = useState(false);
  const [isKissEffectEnabled, setIsKissEffectEnabled] = useState<boolean>(() => {
    const saved = localStorage.getItem("nexa_kiss_effect_enabled");
    return saved !== null ? saved === "true" : true;
  });
  const [kissAnimationType, setKissAnimationType] =
    useState<KissAnimationType>(() => {
      const saved = localStorage.getItem("nexa_kiss_animation_type");
      return saved === "heart_burst" ||
        saved === "floating_lips" ||
        saved === "love_letter_swarm"
        ? (saved as KissAnimationType)
        : "floating_lips";
    });

  const handleKissAnimationTypeChange = useCallback(
    (type: KissAnimationType) => {
      setKissAnimationType(type);
      localStorage.setItem("nexa_kiss_animation_type", type);
    },
    []
  );

  const handleToggleKissEffectEnabled = useCallback((enabled: boolean) => {
    setIsKissEffectEnabled(enabled);
    localStorage.setItem(
      "nexa_kiss_effect_enabled",
      enabled ? "true" : "false"
    );
    if (!enabled) setIsKissing(false);
  }, []);

  const [isShy, setIsShy] = useState<boolean>(false);
  const [activeStageMeme, setActiveStageMeme] = useState<{
    memes: MemeResult[];
    index: number;
  } | null>(null);
  const shyTimerRef = useRef<any>(null);
  const moodResetTimerRef = useRef<any>(null);

  const applyTransientMood = useCallback((mood: NexaMood, resetAfterMs: number = 7000) => {
    if (moodResetTimerRef.current) {
      clearTimeout(moodResetTimerRef.current);
      moodResetTimerRef.current = null;
    }
    setCurrentMood(mood);
    if (mood === "angry" || mood === "crying") {
      moodResetTimerRef.current = setTimeout(() => {
        setCurrentMood((prev) => (prev === mood ? "neutral" : prev));
        moodResetTimerRef.current = null;
      }, resetAfterMs);
    }
  }, []);

  const triggerShy = useCallback((durationMs: number = 8000) => {
    setIsShy(true);
    setCurrentMood("shy");
    if (shyTimerRef.current) clearTimeout(shyTimerRef.current);
    shyTimerRef.current = setTimeout(() => {
      setIsShy(false);
      setCurrentMood("happy");
    }, durationMs);
  }, []);

  const [activeAvatarChar, setActiveAvatarChar] =
    useState<AvatarCharacterId>("realistic");

  // Ensure avatar starts on Realistic character whenever app opens/reloads
  useEffect(() => {
    resetDefaultCharacterToRealistic();
    setActiveAvatarChar(getActiveCharacter());
    const syncCharacter = () => setActiveAvatarChar(getActiveCharacter());
    window.addEventListener("nexa-custom-videos-updated", syncCharacter);
    installProtectedFetchInterceptor();
    memoryRecallEngine.syncAllToServer().catch(() => {});
    return () => {
      window.removeEventListener("nexa-custom-videos-updated", syncCharacter);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (shyTimerRef.current) clearTimeout(shyTimerRef.current);
      if (moodResetTimerRef.current) clearTimeout(moodResetTimerRef.current);
    };
  }, []);

  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    const saved = localStorage.getItem("nexa_chat_history");
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        const seen = new Set();
        return parsed
          .filter((m: any) => {
            const text = (m.text || "").toLowerCase();
            return !(
              text.includes("headache") ||
              text.includes("brain is paining") ||
              text.includes("brain was paining") ||
              text.includes("head is paining") ||
              text.includes("head was paining") ||
              text.includes("ugc ad") ||
              text.includes("create a ugc")
            );
          })
          .map((m: any) => {
            const newId = !m.id || seen.has(m.id) ? getUUID() : m.id;
            seen.add(newId);
            return { ...m, id: newId };
          });
      } catch (e) {
        console.error("Failed to parse chat history", e);
      }
    }
    return [];
  });
  const messagesRef = useRef(messages);

  const liveSessionRef = useRef<LiveSessionManager | null>(null);

  useEffect(() => {
    messagesRef.current = messages;
    try {
      const trimmed = messages.slice(-50).map((m) => {
        if (m.image && m.image.length > 50000) {
          return { ...m, image: undefined };
        }
        return m;
      });
      localStorage.setItem("nexa_chat_history", JSON.stringify(trimmed));
    } catch {
      try {
        const minimal = messages.slice(-15).map((m) => ({
          id: m.id,
          sender: m.sender,
          text: m.text,
          timestamp: m.timestamp,
        }));
        localStorage.setItem("nexa_chat_history", JSON.stringify(minimal));
      } catch {}
    }
    if (liveSessionRef.current && messages.length > 0) {
      const history = messages
        .filter((m) => (m.sender === "user" || m.sender === "nexa") && m.text)
        .map((m) => ({ sender: m.sender as "user" | "nexa", text: m.text }));
      liveSessionRef.current.syncHistory(history);
    }
  }, [messages]);

  const [isMuted, setIsMuted] = useState(false);
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(new Date());
  const [showHabits, setShowHabits] = useState(false);
  const [showChat, setShowChat] = useState(false);
  const [autoSpeakChat, setAutoSpeakChat] = useState<boolean>(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("nexa_auto_speak_chat");
      if (saved === "false") return false;
    }
    return true;
  });
  const [isNexaTyping, setIsNexaTyping] = useState(false);
  const [typingMessageId, setTypingMessageId] = useState<string | null>(null);
  const typingIntervalRef = useRef<any>(null);
  const kissTimerRef = useRef<any>(null);
  const [showPersonalitySidebar, setShowPersonalitySidebar] = useState(false);
  const [personalityMode, setPersonalityMode] = useState<PersonalityMode>(
    () => {
      if (typeof window !== "undefined") {
        const saved = localStorage.getItem("nexa_personality_mode");
        if (saved && saved !== "roast" && saved !== "jarvis") {
          return saved as PersonalityMode;
        }
      }
      return "default";
    }
  );

  const activePersona = getPersonalityById(personalityMode);

  const [voicePitch, setVoicePitch] = useState<number>(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("nexa_voice_pitch");
      if (saved) {
        const p = parseFloat(saved);
        if (!isNaN(p) && p >= 0.5 && p <= 2.0) return p;
      }
    }
    return 1.0;
  });

  const [voiceName, setVoiceName] = useState<string>(() => {
    if (typeof window !== "undefined") {
      const saved = (localStorage.getItem("nexa_voice_name") || "").trim();
      const validCustom = /^[A-Za-z0-9_-]{2,80}$/.test(saved);
      if (saved && validCustom) return saved;
      localStorage.setItem("nexa_voice_name", "Kore");
      return "Kore";
    }
    return "Kore";
  });

  const [isSessionActive, setIsSessionActive] = useState(false);

  const switchPersonalityMode = useCallback(
    async (newMode: PersonalityMode, announce: boolean = true) => {
      const targetPersona = getPersonalityById(newMode);
      const resolvedMode = targetPersona.id as PersonalityMode;
      setPersonalityMode(resolvedMode);
      localStorage.setItem("nexa_personality_mode", resolvedMode);

      const targetVoice =
        targetPersona.defaultVoice ||
        (targetPersona.gender === "male" ? "Fenrir" : "Kore");
      setVoiceName(targetVoice);
      localStorage.setItem("nexa_voice_name", targetVoice);

      resetNexaSession();
      if (liveSessionRef.current) {
        await liveSessionRef.current.switchPersonalityAndVoice(
          resolvedMode,
          targetVoice,
          announce
        );
      }
    },
    []
  );

  const [visionMode, setVisionMode] = useState<"camera" | "screen" | "none">(
    "none"
  );

  const [habits, setHabits] = useState<Habit[]>(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("nexa_habits");
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          const seen = new Set();
          return parsed.map((h: any, idx: number) => {
            const newId =
              !h.id || seen.has(h.id) ? `habit-${idx}-${Date.now()}` : h.id;
            seen.add(newId);
            return { ...h, id: newId };
          });
        } catch {}
      }
    }
    return [
      { id: "1", name: "Drink Water", completedDays: [] },
      { id: "2", name: "Meditation", completedDays: [] },
    ];
  });

  useEffect(() => {
    localStorage.setItem("nexa_habits", JSON.stringify(habits));
  }, [habits]);

  const [showPermissionModal, setShowPermissionModal] = useState(false);
  const [permissionError, setPermissionError] = useState<string | null>(null);
  const [audioEnergy, setAudioEnergy] = useState(0);
  const [cameraStream, setCameraStream] = useState<MediaStream | null>(null);
  const [cameraFacing, setCameraFacing] = useState<"user" | "environment">(
    "user"
  );
  const [isFlashlightOn, setIsFlashlightOn] = useState(false);

  // Timer States
  const [timerSecondsLeft, setTimerSecondsLeft] = useState<number | null>(null);
  const [timerTotalSeconds, setTimerTotalSeconds] = useState<number | null>(
    null
  );
  const [timerLabel, setTimerLabel] = useState<string>("");
  const [isTimerActive, setIsTimerActive] = useState<boolean>(false);

  // Notepad States
  const [showNotepad, setShowNotepad] = useState(false);
  const [notepadContent, setNotepadContent] = useState<string>(() => {
    try {
      return localStorage.getItem("nexa_notepad_content_v1") || "";
    } catch {
      return "";
    }
  });
  const notepadContentRef = useRef(notepadContent);

  // Modal & Feature States
  const [showSettings, setShowSettings] = useState(false);
  const [isDancing, setIsDancing] = useState<boolean>(false);
  const [singingState, setSingingState] = useState<{
    isSinging: boolean;
    songTitle: string;
    genre: string;
  } | null>(null);
  const singingTimerRef = useRef<any>(null);
  const singingRunIdRef = useRef<number>(0);

  const [showLeadFinder, setShowLeadFinder] = useState<boolean>(false);
  const [showCreationStudio, setShowCreationStudio] = useState<boolean>(false);
  const [creationStudioTab, setCreationStudioTab] = useState<
    "ppt" | "thumbnail" | "website" | "document" | "proposal"
  >("ppt");
  const [showBulkWhatsAppModal, setShowBulkWhatsAppModal] =
    useState<boolean>(false);
  const [bulkWhatsAppNumbers, setBulkWhatsAppNumbers] = useState<string[]>([]);
  const [bulkWhatsAppMsg, setBulkWhatsAppMsg] = useState<string>("");
  const [showSoundscapePlayer, setShowSoundscapePlayer] =
    useState<boolean>(false);
  const [focusSoundscapeType, setFocusSoundscapeType] =
    useState<SoundscapeType>("off");
  const [showCustomVideoManager, setShowCustomVideoManager] =
    useState<boolean>(false);
  const [pipelineSteps, setPipelineSteps] = useState<PipelineStep[]>([]);
  const [isPipelineRunning, setIsPipelineRunning] = useState<boolean>(false);
  const [showStudyBoard, setShowStudyBoard] = useState<boolean>(false);
  const [showLocalBridgeModal, setShowLocalBridgeModal] =
    useState<boolean>(false);
  const [showMemoryCenter, setShowMemoryCenter] = useState<boolean>(false);
  const [memoryCenterPrefill, setMemoryCenterPrefill] = useState<{
    title?: string;
    content?: string;
    category?: any;
    tags?: string[];
  } | null>(null);
  const [totalMemoryCount, setTotalMemoryCount] = useState<number>(0);

  // New Cognitive / Email / News / Screen Audit Modals
  const [showBriefingsModal, setShowBriefingsModal] = useState<boolean>(false);
  const [briefingsInitialTab, setBriefingsInitialTab] = useState<
    "briefings" | "research"
  >("briefings");
  const [showEmailDrafterModal, setShowEmailDrafterModal] =
    useState<boolean>(false);
  const [emailDrafterInstruction, setEmailDrafterInstruction] =
    useState<string>("");
  const [showNewsModal, setShowNewsModal] = useState<boolean>(false);
  const [showScreenAuditModal, setShowScreenAuditModal] =
    useState<boolean>(false);
  const [showMemeVideo, setShowMemeVideo] = useState(false);
  const [showToolsMenu, setShowToolsMenu] = useState<boolean>(false);

  // Confirmation dialog state for actionOrchestrator (no window.confirm)
  const [pendingConfirm, setPendingConfirm] = useState<{
    actionType: string;
    target: string;
    description: string;
    resolve: (ok: boolean) => void;
  } | null>(null);

  const requestInAppConfirmation = useCallback(
    (actionType: string, target: string, description: string) => {
      return new Promise<boolean>((resolve) => {
        setPendingConfirm({ actionType, target, description, resolve });
      });
    },
    []
  );

  // Deep-link target view navigation handler (e.g. from invite token targetView)
  const applyTargetView = useCallback((view?: string | null) => {
    if (!view) return;
    const v = view.toLowerCase();
    if (v === "study_board") setShowStudyBoard(true);
    else if (v === "memory_center") setShowMemoryCenter(true);
    else if (v === "lead_finder") setShowLeadFinder(true);
    else if (v === "creation_studio") setShowCreationStudio(true);
    else if (v === "settings") setShowSettings(true);
    else if (v === "habits") setShowHabits(true);
    else if (v === "notepad") setShowNotepad(true);
    else if (v === "soundscapes") setShowSoundscapePlayer(true);
    else if (v === "whatsapp") setShowBulkWhatsAppModal(true);
    else if (v === "news" || v === "news_hub") setShowNewsModal(true);
    else if (v === "briefings" || v === "cognitive_briefings")
      setShowBriefingsModal(true);
    else if (v === "email_drafter") setShowEmailDrafterModal(true);
    else if (v === "video_manager") setShowCustomVideoManager(true);
    else if (v === "chat") setShowChat(true);
  }, []);

  // Bootstrap Access Status & Auto-Redeem Invite Links
  useEffect(() => {
    let active = true;
    const bootstrapAccess = async () => {
      setIsCheckingAccess(true);
      try {
        const params = new URLSearchParams(window.location.search);
        const inviteParam = params.get("invite")?.trim() || "";

        if (inviteParam) {
          setIsProcessingAutoInvite(true);
          const redeemed = await redeemInviteToken(inviteParam);
          // Clean invite token from URL query bar smoothly after attempt
          try {
            params.delete("invite");
            const cleanSearch = params.toString();
            const cleanUrl = `${window.location.pathname}${
              cleanSearch ? `?${cleanSearch}` : ""
            }${window.location.hash}`;
            window.history.replaceState({}, "", cleanUrl);
          } catch {}

          if (active) {
            setAccessStatus(redeemed);
            if (redeemed.authorized) {
              applyTargetView(redeemed.targetView);
            }
          }
          return;
        }

        let status = await fetchAccessStatus();
        if (
          !status.authorized &&
          (status.reason === "unauthenticated" ||
            status.reason === "invalid_link")
        ) {
          const savedInvite = getStoredInviteToken();
          if (savedInvite) {
            setIsProcessingAutoInvite(true);
            status = await redeemInviteToken(savedInvite);
          }
        }

        if (active) {
          setAccessStatus(status);
          if (status.authorized) {
            applyTargetView(status.targetView);
          }
        }
      } catch {
        if (active) {
          setAccessStatus({
            authorized: false,
            role: null,
            appVisibility: "private",
            needsOwnerSetup: false,
            reason: "unauthenticated",
            message: "Unable to verify access right now. Try refreshing.",
            contact: DEFAULT_OWNER_CONTACT,
          });
        }
      } finally {
        if (active) {
          setIsProcessingAutoInvite(false);
          setIsCheckingAccess(false);
        }
      }
    };

    bootstrapAccess();

    const handleRevoked = (ev: any) => {
      const detail = ev?.detail || {};
      setAccessStatus((prev) => ({
        authorized: false,
        role: null,
        appVisibility: prev?.appVisibility || "private",
        needsOwnerSetup: Boolean(prev?.needsOwnerSetup),
        reason: detail.reason || "revoked",
        message: detail.message || "Your access link has expired or been locked.",
        contact: prev?.contact || DEFAULT_OWNER_CONTACT,
      }));
      setShowOwnerAccessModal(false);
    };
    window.addEventListener("nexa-access-revoked", handleRevoked);
    return () => {
      active = false;
      window.removeEventListener("nexa-access-revoked", handleRevoked);
    };
  }, [applyTargetView]);

  useEffect(() => {
    const today = new Date().toISOString().split("T")[0];

    const handleRemoteUpdate = (e: any) => {
      const { habitTitle, completed } = e.detail;
      setHabits((prev) =>
        prev.map((h) => {
          if (h.name.toLowerCase().includes(habitTitle.toLowerCase())) {
            const isCurrentlyCompleted = h.completedDays.includes(today);
            if (completed && !isCurrentlyCompleted) {
              return { ...h, completedDays: [...h.completedDays, today] };
            } else if (!completed && isCurrentlyCompleted) {
              return {
                ...h,
                completedDays: h.completedDays.filter((d) => d !== today),
              };
            }
          }
          return h;
        })
      );
    };
    window.addEventListener("nexa-update-habit", handleRemoteUpdate);

    const handleRemoteAdd = (e: any) => {
      const { habitTitle } = e.detail;
      setHabits((prev) => {
        if (
          prev.some((h) => h.name.toLowerCase() === habitTitle.toLowerCase())
        ) {
          return prev;
        }
        const newId =
          "habit-" + Math.random().toString(36).substring(2, 15) + "-" + Date.now();
        return [...prev, { id: newId, name: habitTitle, completedDays: [] }];
      });
    };
    window.addEventListener("nexa-add-habit", handleRemoteAdd);

    const handleOpenVideoManager = () => setShowCustomVideoManager(true);
    window.addEventListener(
      "nexa-open-custom-videos-manager",
      handleOpenVideoManager
    );

    const handleOpenMemoryCenter = (e: any) => {
      if (e?.detail?.prefill) {
        setMemoryCenterPrefill(e.detail.prefill);
      }
      setShowMemoryCenter(true);
    };

    const handleMemoryChanged = () => {
      nexaMemoryStorage
        .getAll()
        .then((all) => setTotalMemoryCount(all.length))
        .catch(() => {});
    };

    window.addEventListener("nexa-open-memory-center", handleOpenMemoryCenter);
    window.addEventListener("nexa-memory-changed", handleMemoryChanged);
    nexaMemoryStorage
      .getAll()
      .then((all) => setTotalMemoryCount(all.length))
      .catch(() => {});

    return () => {
      window.removeEventListener("nexa-update-habit", handleRemoteUpdate);
      window.removeEventListener("nexa-add-habit", handleRemoteAdd);
      window.removeEventListener(
        "nexa-open-custom-videos-manager",
        handleOpenVideoManager
      );
      window.removeEventListener(
        "nexa-open-memory-center",
        handleOpenMemoryCenter
      );
      window.removeEventListener("nexa-memory-changed", handleMemoryChanged);
    };
  }, []);

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (liveSessionRef.current) {
      liveSessionRef.current.isMuted = isMuted;
    }
  }, [isMuted]);

  useEffect(() => {
    if (liveSessionRef.current) {
      liveSessionRef.current.setMicMuted(isMicMuted);
    }
  }, [isMicMuted]);

  const toggleMicListening = () => {
    setIsMicMuted((prev) => {
      const next = !prev;
      if (liveSessionRef.current) {
        liveSessionRef.current.setMicMuted(next);
      }
      return next;
    });
  };

  useEffect(() => {
    if (showStudyBoard) conversationState.setActivePanel("study_board");
    else if (showMemoryCenter)
      conversationState.setActivePanel("memory_center" as any);
    else if (showNotepad) conversationState.setActivePanel("notepad");
    else if (showHabits) conversationState.setActivePanel("habits");
    else if (showSettings) conversationState.setActivePanel("settings");
    else if (showLeadFinder) conversationState.setActivePanel("lead_finder");
    else if (showCreationStudio)
      conversationState.setActivePanel("creation_studio");
    else if (showBulkWhatsAppModal)
      conversationState.setActivePanel("whatsapp");
    else if (showSoundscapePlayer)
      conversationState.setActivePanel("soundscapes");
    else if (showLocalBridgeModal)
      conversationState.setActivePanel("local_bridge");
    else if (showNewsModal) conversationState.setActivePanel("news_hub" as any);
    else if (showBriefingsModal)
      conversationState.setActivePanel("briefings" as any);
    else if (showEmailDrafterModal)
      conversationState.setActivePanel("email_drafter" as any);
    else if (showCustomVideoManager)
      conversationState.setActivePanel("video_manager" as any);
    else if (showScreenAuditModal)
      conversationState.setActivePanel("screen_audit" as any);
    else conversationState.setActivePanel(null);
  }, [
    showStudyBoard,
    showMemoryCenter,
    showNotepad,
    showHabits,
    showSettings,
    showLeadFinder,
    showCreationStudio,
    showBulkWhatsAppModal,
    showSoundscapePlayer,
    showLocalBridgeModal,
    showNewsModal,
    showBriefingsModal,
    showEmailDrafterModal,
    showCustomVideoManager,
    showScreenAuditModal,
  ]);

  const handlePitchChange = (newPitch: number) => {
    setVoicePitch(newPitch);
    if (liveSessionRef.current) {
      liveSessionRef.current.setVoicePitch(newPitch);
    } else {
      localStorage.setItem("nexa_voice_pitch", String(newPitch));
    }
  };

  const handleVoiceChange = (newVoice: string) => {
    setVoiceName(newVoice);
    localStorage.setItem("nexa_voice_name", newVoice);
    if (liveSessionRef.current) {
      liveSessionRef.current.setVoiceName(newVoice);
    }
  };

  useEffect(() => {
    notepadContentRef.current = notepadContent;
    notepadSyncService.syncLiveContent(notepadContent);
    const timer = setTimeout(() => {
      if (liveSessionRef.current && notepadContent.trim()) {
        liveSessionRef.current.syncNotepadContext(notepadContent);
      }
    }, 900);
    return () => clearTimeout(timer);
  }, [notepadContent]);

  const handleTimerEnd = useCallback(async () => {
    const shoutText = "Your time is over.";
    setMessages((prev) => [
      ...prev,
      { id: getUUID(), sender: "nexa", text: shoutText },
    ]);
    setCurrentMood("sassy");
    setAppState("speaking");
    try {
      const audioBase64 = await getNexaAudio(shoutText, personalityMode);
      if (audioBase64) {
        await playPCM(audioBase64, 3.0);
      }
    } catch {}
    setAppState("idle");
    setCurrentMood("neutral");
    setTimerSecondsLeft(null);
    setTimerTotalSeconds(null);
    setTimerLabel("");
    setIsTimerActive(false);
  }, [personalityMode]);

  useEffect(() => {
    let intervalId: any;
    if (isTimerActive && timerSecondsLeft !== null && timerSecondsLeft > 0) {
      intervalId = setInterval(() => {
        setTimerSecondsLeft((prev) => {
          if (prev === null || prev <= 1) {
            clearInterval(intervalId);
            setIsTimerActive(false);
            handleTimerEnd();
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    }
    return () => {
      if (intervalId) clearInterval(intervalId);
    };
  }, [isTimerActive, timerSecondsLeft, handleTimerEnd]);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, appState]);

  const playKissSound = useCallback(() => {
    try {
      const AudioCtxClass =
        window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtxClass) {
        const audioCtx = new AudioCtxClass();
        const now = audioCtx.currentTime;
        const bufferSize = audioCtx.sampleRate * 0.45;
        const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;

        const noiseNode = audioCtx.createBufferSource();
        noiseNode.buffer = buffer;
        const bpFilter = audioCtx.createBiquadFilter();
        bpFilter.type = "bandpass";
        bpFilter.frequency.setValueAtTime(1700, now);
        bpFilter.frequency.exponentialRampToValueAtTime(1100, now + 0.18);
        bpFilter.Q.setValueAtTime(2.2, now);
        const noiseGain = audioCtx.createGain();
        noiseGain.gain.setValueAtTime(0, now);
        noiseGain.gain.linearRampToValueAtTime(0.45, now + 0.02);
        noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
        noiseNode.connect(bpFilter);
        bpFilter.connect(noiseGain);
        noiseGain.connect(audioCtx.destination);

        const popOsc = audioCtx.createOscillator();
        popOsc.type = "sine";
        popOsc.frequency.setValueAtTime(200, now);
        popOsc.frequency.exponentialRampToValueAtTime(55, now + 0.07);
        const popGain = audioCtx.createGain();
        popGain.gain.setValueAtTime(0, now);
        popGain.gain.linearRampToValueAtTime(0.75, now + 0.012);
        popGain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
        popOsc.connect(popGain);
        popGain.connect(audioCtx.destination);

        noiseNode.start(now);
        popOsc.start(now);
        noiseNode.stop(now + 0.45);
        popOsc.stop(now + 0.45);
      }
    } catch {}
  }, []);

  const handleKiss = useCallback(
    (forceState?: boolean | "toggle", specificType?: KissAnimationType) => {
      if (kissTimerRef.current) {
        clearTimeout(kissTimerRef.current);
        kissTimerRef.current = null;
      }
      setIsKissEffectEnabled(true);
      if (specificType) {
        setKissAnimationType(specificType);
        localStorage.setItem("nexa_kiss_animation_type", specificType);
      }
      setIsKissing((prev) => {
        const next =
          forceState === "toggle"
            ? !prev
            : typeof forceState === "boolean"
            ? forceState
            : true;
        if (next) {
          setCurrentMood("happy");
          playKissSound();
          kissTimerRef.current = setTimeout(() => {
            setIsKissing(false);
            setIsKissEffectEnabled(false);
            kissTimerRef.current = null;
          }, 20000);
        } else {
          setIsKissEffectEnabled(false);
        }
        return next;
      });
    },
    [playKissSound]
  );

  const stopNexaSing = useCallback(() => {
    if (singingTimerRef.current) {
      clearTimeout(singingTimerRef.current);
      singingTimerRef.current = null;
    }
    setSingingState(null);
    setIsDancing(false);
    stopSingingAccompaniment();
  }, []);

  useEffect(() => {
    const handleStopAll = () => {
      if (kissTimerRef.current) {
        clearTimeout(kissTimerRef.current);
        kissTimerRef.current = null;
      }
      setShowMemeVideo(false);
      setIsKissing(false);
      setIsKissEffectEnabled(false);
      setIsDancing(false);
      stopNexaSing();
      stopAllPCM();
      conversationState.setActivePanel(null);
    };
    window.addEventListener("nexa-stop-avatar-animations", handleStopAll);
    window.addEventListener("nexa-dismiss-overlay", handleStopAll);
    return () => {
      window.removeEventListener("nexa-stop-avatar-animations", handleStopAll);
      window.removeEventListener("nexa-dismiss-overlay", handleStopAll);
    };
  }, [stopNexaSing]);

  const handleNexaSing = useCallback(
    async (
      songTitle: string,
      genre: string = "pop",
      lyrics: string = "",
      playBacking: boolean = true,
      isFromLiveSession: boolean = false
    ) => {
      const currentRun = ++singingRunIdRef.current;
      stopAllPCM();
      if (singingTimerRef.current) {
        clearTimeout(singingTimerRef.current);
        singingTimerRef.current = null;
      }

      setSingingState({ isSinging: true, songTitle, genre });
      setIsDancing(true);

      if (playBacking) {
        await playSingingAccompaniment(genre, 35);
      }

      const isLiveActive =
        isFromLiveSession ||
        (liveSessionRef.current &&
          (liveSessionRef.current as any).isConnected?.());

      if (!isLiveActive && lyrics && !isMuted) {
        try {
          setAppState("speaking");
          const audioBuffer = await getNexaAudio(
            lyrics,
            personalityMode,
            true
          );
          if (singingRunIdRef.current === currentRun && audioBuffer) {
            await playPCM(audioBuffer);
            if (singingRunIdRef.current === currentRun) {
              setAppState("idle");
            }
          }
        } catch {}
      }

      singingTimerRef.current = setTimeout(() => {
        if (singingRunIdRef.current === currentRun) {
          setSingingState(null);
          setIsDancing(false);
          stopSingingAccompaniment();
        }
      }, 35000);
    },
    [isMuted, personalityMode]
  );

  const triggerGuidanceViolation = useCallback(() => {
    stopAllPCM();
    stopNexaSing();
    setIsSessionActive(false);
    setVisionMode("none");
    setCameraStream(null);
    setIsFlashlightOn(false);
    DeviceManager.toggleFlashlight(false);
    if (liveSessionRef.current) {
      try {
        liveSessionRef.current.stop();
      } catch {}
      liveSessionRef.current = null;
    }

    setShowMemeVideo(true);
    setAppState("idle");
    setCurrentMood("sassy");

    setMessages((prev) => [
      ...prev,
      {
        id: getUUID(),
        sender: "nexa",
        text: "Let's pause there and switch to something constructive and positive, Bhavik!",
      },
    ]);

    setTimeout(() => {
      setShowMemeVideo(false);
    }, 6000);
  }, [stopNexaSing]);

  const openPanelByName = useCallback(
    (panel?: string) => {
      if (!panel) return;
      if (panel === "study_board") {
        setShowStudyBoard(true);
        conversationState.setActivePanel("study_board");
      } else if (panel === "notepad") {
        setShowNotepad(true);
        conversationState.setActivePanel("notepad");
      } else if (panel === "habits") {
        setShowHabits(true);
        conversationState.setActivePanel("habits");
      } else if (panel === "settings") {
        setShowSettings(true);
        conversationState.setActivePanel("settings");
      } else if (panel === "lead_finder") {
        setShowLeadFinder(true);
        conversationState.setActivePanel("lead_finder");
      } else if (panel === "creation_studio") {
        setShowCreationStudio(true);
        conversationState.setActivePanel("creation_studio");
      } else if (panel === "whatsapp") {
        setShowBulkWhatsAppModal(true);
        conversationState.setActivePanel("whatsapp");
      } else if (panel === "soundscapes") {
        setShowSoundscapePlayer(true);
        conversationState.setActivePanel("soundscapes");
      } else if (panel === "local_bridge") {
        setShowLocalBridgeModal(true);
        conversationState.setActivePanel("local_bridge");
      } else if (panel === "video_manager" || panel === "videos") {
        setShowCustomVideoManager(true);
        conversationState.setActivePanel("video_manager" as any);
      } else if (panel === "news_hub" || panel === "news") {
        setShowNewsModal(true);
      } else if (panel === "email_drafter") {
        setShowEmailDrafterModal(true);
      } else if (panel === "briefings") {
        setBriefingsInitialTab("briefings");
        setShowBriefingsModal(true);
      } else if (panel === "research") {
        setBriefingsInitialTab("research");
        setShowBriefingsModal(true);
      } else if (panel === "screen_audit") {
        setShowScreenAuditModal(true);
      } else if (panel === "memory_center") {
        setShowMemoryCenter(true);
      }
    },
    []
  );

  const executeDeviceAction = useCallback(
    async (deviceAction: any) => {
      if (!deviceAction) return;
      const { type, param } = deviceAction;
      switch (type) {
        case "flashlight": {
          const success = await DeviceManager.toggleFlashlight(param);
          if (success) setIsFlashlightOn(param);
          break;
        }
        case "launch_app": {
          const res = await DeviceManager.launchApp(param);
          if (!res.success) {
            setMessages((prev) => [
              ...prev,
              { id: getUUID(), sender: "nexa", text: res.message },
            ]);
          }
          break;
        }
        case "clipboard_write": {
          await DeviceManager.copyToClipboard(param);
          break;
        }
        case "clipboard_read": {
          const text = await DeviceManager.readFromClipboard();
          const responseText = text
            ? `Found this on your clipboard, Bhavik: "${text}"`
            : "Your clipboard is currently empty, Bhavik!";
          setMessages((prev) => [
            ...prev,
            { id: getUUID(), sender: "nexa", text: responseText },
          ]);
          break;
        }
        case "notification": {
          await DeviceManager.triggerNotification(param.title, param.body);
          break;
        }
        case "open_notepad":
          setShowNotepad(true);
          break;
        case "open_study_board":
          setShowStudyBoard(true);
          if (personalityMode !== "sensei") {
            switchPersonalityMode("sensei");
          }
          break;
        case "open_settings":
          setShowSettings(true);
          break;
        case "change_voice":
          if (param) handleVoiceChange(param);
          setShowSettings(true);
          break;
        case "switch_personality":
          if (param) await switchPersonalityMode(param);
          break;
        case "switch_camera":
          if (liveSessionRef.current) {
            await liveSessionRef.current.switchCamera(param);
            setCameraFacing(param);
          }
          break;
        case "set_timer": {
          const { duration, label } = param;
          setTimerTotalSeconds(duration);
          setTimerSecondsLeft(duration);
          setTimerLabel(label);
          setIsTimerActive(true);
          break;
        }
        case "play_birthday_melody":
          playBirthdayMelody();
          break;
        case "sing_song": {
          const { songTitle, genre, lyrics } = param || {};
          handleNexaSing(songTitle || "Song", genre || "pop", lyrics || "");
          break;
        }
        case "transcribe_and_sing": {
          const query = param?.query || "Musical Melody";
          try {
            const transcribed = await transcribeSongFromGoogleAndYouTube(query);
            setNotepadContent(
              (prev) =>
                `=== [SONG TRANSCRIPTION] ${transcribed.songTitle} (${transcribed.artist}) ===\n\n${transcribed.fullLyrics}\n\n` +
                (prev ? `\n--- Previous Notes ---\n${prev}` : "")
            );
            setShowNotepad(true);
            handleNexaSing(
              transcribed.songTitle,
              transcribed.genre,
              transcribed.singingPerformance,
              true
            );
          } catch {}
          break;
        }
        case "add_habit":
          window.dispatchEvent(
            new CustomEvent("nexa-add-habit", { detail: { habitTitle: param } })
          );
          setShowHabits(true);
          break;
        case "update_habit":
          window.dispatchEvent(
            new CustomEvent("nexa-update-habit", { detail: param })
          );
          setShowHabits(true);
          break;
        case "toggle_kiss": {
          const action =
            param?.action ??
            (typeof param === "boolean"
              ? param
                ? "on"
                : "off"
              : param?.active);
          const specificType = param?.animationType as
            | KissAnimationType
            | undefined;
          if (action === "off" || action === false) {
            setIsKissing(false);
          } else if (action === "toggle") {
            handleKiss("toggle", specificType);
          } else {
            handleKiss(true, specificType);
          }
          break;
        }
        case "trigger_shy":
          triggerShy(param?.duration || 8000);
          break;
        case "close_current_panel":
        case "stop_avatar_animations_and_overlays":
          setShowStudyBoard(false);
          setShowNotepad(false);
          setShowHabits(false);
          setShowSettings(false);
          setShowLeadFinder(false);
          setShowCreationStudio(false);
          setShowBulkWhatsAppModal(false);
          setShowSoundscapePlayer(false);
          setShowCustomVideoManager(false);
          setShowNewsModal(false);
          setShowBriefingsModal(false);
          setShowEmailDrafterModal(false);
          setShowScreenAuditModal(false);
          setShowPersonalitySidebar(false);
          setShowPermissionModal(false);
          setIsKissing(false);
          setIsShy(false);
          setShowMemeVideo(false);
          setIsDancing(false);
          stopNexaSing();
          stopAllPCM();
          conversationState.setActivePanel(null);
          setAppState("idle");
          break;
        case "close_panel": {
          const p = param?.panel;
          if (p === "study_board") setShowStudyBoard(false);
          else if (p === "notepad") setShowNotepad(false);
          else if (p === "habits") setShowHabits(false);
          else if (p === "settings") setShowSettings(false);
          else if (p === "lead_finder") setShowLeadFinder(false);
          else if (p === "creation_studio") setShowCreationStudio(false);
          else if (p === "whatsapp") setShowBulkWhatsAppModal(false);
          else if (p === "soundscapes") setShowSoundscapePlayer(false);
          else if (p === "local_bridge") setShowLocalBridgeModal(false);
          else if (p === "video_manager" || p === "videos")
            setShowCustomVideoManager(false);
          else if (p === "news" || p === "news_hub") setShowNewsModal(false);
          else if (p === "email_drafter") setShowEmailDrafterModal(false);
          else if (p === "briefings") setShowBriefingsModal(false);
          conversationState.setActivePanel(null);
          break;
        }
        case "open_panel":
          openPanelByName(param?.panel);
          break;
        case "local_cli":
          if (param?.command) {
            setShowLocalBridgeModal(true);
            localSystemBridge.executeCommand(param.command);
          }
          break;
        case "local_app_control":
          if (param?.action === "launch")
            localSystemBridge.launchLocalApp(param.target);
          else if (param?.action === "kill")
            localSystemBridge.killProcess(param.target);
          setShowLocalBridgeModal(true);
          break;
        case "boost_volume":
          setIsMuted(false);
          break;
        case "save_memory":
          if (param) {
            memoryManager.addDurableFact("instruction", param);
            window.dispatchEvent(new CustomEvent("nexa_memory_updated"));
          }
          break;
        case "forget_memory":
          memoryManager.forgetMatching(param || "");
          if (liveSessionRef.current) {
            liveSessionRef.current.forgetDirectives(param || "");
            liveSessionRef.current.cleanHistoryMatching(param || "");
          }
          window.dispatchEvent(new CustomEvent("nexa_memory_updated"));
          break;
      }
    },
    [
      personalityMode,
      switchPersonalityMode,
      handleNexaSing,
      handleKiss,
      triggerShy,
      openPanelByName,
      stopNexaSing,
    ]
  );

  // Silent chatbot typewriter reply (zero screen subtitle overlay)
  const typeReplyLikeChatbot = useCallback(
    (fullText: string, onComplete?: () => void) => {
      const sanitizedFullText = sanitizeSpeechAndFiller(fullText).trim();
      setIsNexaTyping(false);
      const botMsgId = getUUID();
      setTypingMessageId(botMsgId);
      setMessages((prev) => [
        ...prev,
        { id: botMsgId, sender: "nexa", text: "" },
      ]);

      let charIndex = 0;
      if (typingIntervalRef.current) clearInterval(typingIntervalRef.current);

      typingIntervalRef.current = setInterval(() => {
        const step = Math.max(20, Math.ceil(sanitizedFullText.length / 20));
        charIndex = Math.min(sanitizedFullText.length, charIndex + step);
        const currentChunk = sanitizedFullText.slice(0, charIndex);

        setMessages((prev) =>
          prev.map((m) =>
            m.id === botMsgId ? { ...m, text: currentChunk } : m
          )
        );

        if (charIndex >= sanitizedFullText.length) {
          clearInterval(typingIntervalRef.current);
          typingIntervalRef.current = null;
          setTypingMessageId(null);
          setAppState((prev) => (prev === "speaking" ? prev : "idle"));
          if (onComplete) onComplete();
        }
      }, 12);
    },
    []
  );

  const speakChatReplyIfEnabled = useCallback(
    async (spokenText: string, userPrompt?: string) => {
      const clean = sanitizeSpeechAndFiller(spokenText).trim();
      if (!clean || isMuted || !autoSpeakChat || isSessionActive) return;
      try {
        stopAllPCM();
        setAppState("speaking");
        const isExplicitShout =
          /\b(?:shout|chillao|zor\s+se\s+(?:bolo|chillao)|yell|scream)\b/i.test(
            userPrompt || ""
          );
        await speakNexaTextStream(
          clean,
          voiceName || activePersona.defaultVoice || "Kore",
          false,
          {
            personalityId: personalityMode,
            userPrompt,
            pitch: voicePitch,
            volumeMultiplier: isExplicitShout ? 2.15 : 1.5,
            onEmotionChange: (emotion) => {
              if (emotion === "angry") applyTransientMood("angry");
              else if (emotion === "sad" || emotion === "crying")
                applyTransientMood("crying");
              else if (emotion === "shy") triggerShy(6000);
            },
          }
        );
      } catch (err) {
        console.warn("[Chat TTS] Playback skipped:", err);
      } finally {
        setAppState((prev) => (prev === "speaking" ? "idle" : prev));
        if (moodResetTimerRef.current) {
          clearTimeout(moodResetTimerRef.current);
          moodResetTimerRef.current = setTimeout(() => {
            setCurrentMood("neutral");
            moodResetTimerRef.current = null;
          }, 1500);
        }
      }
    },
    [
      isMuted,
      autoSpeakChat,
      isSessionActive,
      voiceName,
      activePersona.defaultVoice,
      personalityMode,
      voicePitch,
      applyTransientMood,
      triggerShy,
    ]
  );

  const handleAutonomousPipeline = useCallback(
    async (userPrompt: string) => {
      setIsPipelineRunning(true);
      setAppState("processing");
      setIsNexaTyping(true);

      const handlers: AutonomousToolHandlers = {
        searchWeb: async (query: string) => {
          if (
            personalityMode === "oliviya" ||
            query.toLowerCase().includes("olivia") ||
            query.toLowerCase().includes("oliviya")
          ) {
            const res = await multiSourceIntelligenceSearch(query);
            return res.formattedOutput;
          }
          return await fastWebSearch(query, 240);
        },
        openStudyBoard: () => setShowStudyBoard(true),
        openCreationStudio: (tab) => {
          setCreationStudioTab(tab);
          setShowCreationStudio(true);
        },
        writeToNotepad: (text, openPanel) => {
          setNotepadContent((prev) => (prev ? `${prev}\n\n${text}` : text));
          if (openPanel) setShowNotepad(true);
        },
      };

      try {
        const result = await runAutonomousToolChain(
          userPrompt,
          handlers,
          (updatedSteps) => {
            setPipelineSteps([...updatedSteps]);
          }
        );

        typeReplyLikeChatbot(result.finalSpeech);
        void speakChatReplyIfEnabled(result.finalSpeech, userPrompt);
      } catch {
        typeReplyLikeChatbot(
          "Autonomous pipeline completed with your current system actions."
        );
      } finally {
        setIsPipelineRunning(false);
        setTimeout(() => setPipelineSteps([]), 4500);
      }
    },
    [typeReplyLikeChatbot, personalityMode, speakChatReplyIfEnabled]
  );

  // Toggle live listening / camera / screen
  const toggleListening = useCallback(
    async (mode: "camera" | "screen" | "none" = "none") => {
      primeMobileAudioContext(24000);

      if (isSessionActive && visionMode === mode) {
        if (mode !== "none") {
          setVisionMode("none");
          if (liveSessionRef.current) {
            liveSessionRef.current.updateMedia("none");
          }
          if (mode === "screen") {
            continuousScreenObserver.stopObserving(false);
          }
          return;
        }

        setIsSessionActive(false);
        setVisionMode("none");
        setCameraStream(null);
        setIsFlashlightOn(false);
        DeviceManager.toggleFlashlight(false);
        continuousScreenObserver.stopObserving(false);
        stopNexaSing();
        if (liveSessionRef.current) {
          liveSessionRef.current.stop();
          liveSessionRef.current = null;
        }
        setAppState("idle");
        return;
      }

      if (isSessionActive && liveSessionRef.current) {
        setVisionMode(mode);
        try {
          await liveSessionRef.current.updateMedia(mode);
          const s = liveSessionRef.current.getVideoStream();
          if (mode === "screen" && s) {
            continuousScreenObserver.startObserving(s);
          } else {
            continuousScreenObserver.stopObserving(false);
          }
        } catch {
          setVisionMode("none");
        }
        return;
      }

      const session = new LiveSessionManager();
      try {
        setIsSessionActive(true);
        setVisionMode(mode);

        session.isMuted = isMuted;
        session.setMicMuted(isMicMuted);
        session.setVoicePitch(voicePitch);
        session.setVoiceName(voiceName || activePersona.defaultVoice || "Kore");
        session.onDanceToggle = (dance) => setIsDancing(dance);
        session.onSingSong = (
          songTitle,
          genre,
          lyrics,
          playBackingTrack
        ) => {
          handleNexaSing(songTitle, genre, lyrics, playBackingTrack, true);
        };
        liveSessionRef.current = session;

        session.onVideoStreamChange = (stream) => {
          setCameraStream(stream);
          if (mode === "screen" && stream) {
            continuousScreenObserver.startObserving(stream);
          }
        };
        setCameraStream(session.getVideoStream());
        setCameraFacing(session.facingMode);

        session.onStateChange = (state) => {
          setAppState(state);
          if (state === "listening") {
            stopNexaSing();
          }
        };

        session.onMessage = (sender, text, isFinal = true) => {
          const cleanText =
            sender === "nexa" ? sanitizeSpeechAndFiller(text).trim() : text;
          setMessages((prev) => {
            if (isFinal === false) {
              const last = prev[prev.length - 1];
              if (last && last.sender === sender && last.isFinal === false) {
                return [
                  ...prev.slice(0, -1),
                  { ...last, text: cleanText, isFinal: false },
                ];
              }
              return [
                ...prev,
                { id: getUUID(), sender, text: cleanText, isFinal: false },
              ];
            }
            const last = prev[prev.length - 1];
            if (last && last.sender === sender && last.isFinal === false) {
              return [
                ...prev.slice(0, -1),
                { ...last, text: cleanText, isFinal: true },
              ];
            }
            return [
              ...prev,
              { id: getUUID(), sender, text: cleanText, isFinal: true },
            ];
          });
        };

        session.onError = (errMsg: string) => {
          setMessages((prev) => [
            ...prev,
            { id: getUUID(), sender: "nexa", text: `Live Voice Notice: ${errMsg}` },
          ]);
        };

        session.onGuidanceViolation = () => triggerGuidanceViolation();
        session.onKiss = (action?: boolean | "toggle") => handleKiss(action);
        session.onMoodChange = (mood) => applyTransientMood(mood);
        session.onEmotionChange = (emotion) => {
          if (emotion === "angry") applyTransientMood("angry");
          else if (emotion === "sad" || emotion === "crying") applyTransientMood("crying");
        };
        session.onEnergyChange = (energy) => setAudioEnergy(energy);

        session.onSetTimer = (duration: number, label: string) => {
          setTimerTotalSeconds(duration);
          setTimerSecondsLeft(duration);
          setTimerLabel(label);
          setIsTimerActive(true);
        };
        session.onUpdateHabit = (habitTitle: string, completed: boolean) => {
          window.dispatchEvent(
            new CustomEvent("nexa-update-habit", {
              detail: { habitTitle, completed },
            })
          );
          setShowHabits(true);
        };
        session.onAddHabit = (habitTitle: string) => {
          window.dispatchEvent(
            new CustomEvent("nexa-add-habit", { detail: { habitTitle } })
          );
          setShowHabits(true);
        };
        session.onWriteToNotepad = (content: string, openNotepad: boolean) => {
          setNotepadContent(content);
          if (openNotepad) setShowNotepad(true);
        };
        session.onReadFromNotepad = () => notepadContentRef.current;

        session.onOrganizeGmail = (_action: string, query: string) => {
          setEmailDrafterInstruction(
            query ? `Draft an email regarding: ${query}` : ""
          );
          setShowEmailDrafterModal(true);
        };
        session.onBulkWhatsApp = (numbers: string[], message: string) => {
          setBulkWhatsAppNumbers(numbers);
          setBulkWhatsAppMsg(message);
          setShowBulkWhatsAppModal(true);
        };
        session.onFocusSoundscape = (type: string) => {
          setFocusSoundscapeType(type as SoundscapeType);
          setShowSoundscapePlayer(true);
        };
        session.onOpenCreationStudio = (tab: string) => {
          const validTab = [
            "ppt",
            "thumbnail",
            "website",
            "document",
            "proposal",
          ].includes(tab)
            ? (tab as "ppt" | "thumbnail" | "website" | "document" | "proposal")
            : "ppt";
          setCreationStudioTab(validTab);
          setShowCreationStudio(true);
        };
        session.onStartStudyMode = (
          durationMinutes: number,
          soundscape: string
        ) => {
          if (durationMinutes && durationMinutes > 0) {
            setTimerTotalSeconds(durationMinutes * 60);
            setTimerSecondsLeft(durationMinutes * 60);
            setTimerLabel("Study & Focus Session");
            setIsTimerActive(true);
          }
          if (soundscape && soundscape !== "off") {
            setFocusSoundscapeType(soundscape as SoundscapeType);
            setShowSoundscapePlayer(true);
          }
        };
        session.onCommand = async (rawUrl: string) => {
          const url = String(rawUrl || "").trim();
          if (!url || url.startsWith("about:") || url.includes("about:blank")) return;
          let appName = "";
          const isDeep =
            url.includes("search_query=") ||
            url.includes("/search") ||
            url.includes("q=") ||
            url.includes("text=") ||
            url.includes("phone=");
          if (!isDeep && DeviceManager.isAndroidNative()) {
            if (url.startsWith("https://www.youtube.com")) appName = "youtube";
            else if (url.startsWith("https://web.whatsapp.com"))
              appName = "whatsapp";
            else if (url.includes("maps.google.com") && !url.includes("?"))
              appName = "maps";
          }
          if (appName) {
            const res = await DeviceManager.launchApp(appName);
            if (res.success) return;
          }
          const normalizedHref = /^https?:\/\//i.test(url) ? url : `https://${url}`;
          const link = document.createElement("a");
          link.href = normalizedHref;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
        };
        session.onSwitchPersonality = (newMode) =>
          switchPersonalityMode(newMode);
        session.onMemesFound = (foundMemes: MemeResult[], topic: string) => {
          if (!foundMemes.length) return;
          setActiveStageMeme({ memes: foundMemes, index: 0 });
          const top = foundMemes[0];
          const caption =
            top.suggestedReaction ||
            `Found ${foundMemes.length} meme${foundMemes.length > 1 ? "s" : ""} on "${topic}" — check this one out!`;
          setMessages((prev) => [
            ...prev,
            {
              id: getUUID(),
              sender: "nexa",
              text: caption,
              meme: top,
              memes: foundMemes,
              activeMemeIndex: 0,
            },
          ]);
        };

        await session.start(mode, personalityMode);
      } catch (e: any) {
        const errMsg = e?.message || String(e);
        if (mode !== "none") {
          try {
            setVisionMode("none");
            await session.start("none", personalityMode);
            return;
          } catch {}
        }
        const isPermissionDenied =
          errMsg.toLowerCase().includes("permission") ||
          errMsg.includes("NotAllowedError");
        if (isPermissionDenied) {
          setPermissionError(errMsg);
          setShowPermissionModal(true);
        }
        setIsSessionActive(false);
        setVisionMode("none");
        setAppState("idle");
        if (liveSessionRef.current) {
          try {
            liveSessionRef.current.stop();
          } catch {}
          liveSessionRef.current = null;
        }
      }
    },
    [
      isSessionActive,
      visionMode,
      isMuted,
      isMicMuted,
      voicePitch,
      voiceName,
      activePersona.defaultVoice,
      personalityMode,
      handleNexaSing,
      triggerGuidanceViolation,
      handleKiss,
      switchPersonalityMode,
      stopNexaSing,
    ]
  );

  // Build orchestrator context for high-level voice & text routing
  const orchestratorCtxRef = useRef<OrchestratorContext | null>(null);
  orchestratorCtxRef.current = {
    getNotepadText: () => notepadContentRef.current,
    requestConfirmation: requestInAppConfirmation,
    openModulePanel: openPanelByName,
    closeModulePanel: (panel?: string) => {
      if (panel) executeDeviceAction({ type: "close_panel", param: { panel } });
      else executeDeviceAction({ type: "close_current_panel" });
    },
    toggleWebcam: async (desired?: boolean) => {
      const wantOn = desired ?? visionMode !== "camera";
      if (wantOn && visionMode !== "camera") {
        await toggleListening("camera");
        return { ok: true, message: "Webcam enabled for NEXA Vision." };
      }
      if (!wantOn && visionMode === "camera") {
        await toggleListening("camera");
        return { ok: true, message: "Webcam turned off." };
      }
      return { ok: true, message: "Webcam state already active." };
    },
    toggleScreenShare: async (desired?: boolean) => {
      const wantOn = desired ?? visionMode !== "screen";
      if (wantOn && visionMode !== "screen") {
        await toggleListening("screen");
        return {
          ok: true,
          message: "Screen share enabled. Continuous observer active.",
        };
      }
      if (!wantOn && visionMode === "screen") {
        await toggleListening("screen");
        return { ok: true, message: "Screen share stopped." };
      }
      return { ok: true, message: "Screen share state unchanged." };
    },
    analyzeObservedWebsite: async () => {
      setShowScreenAuditModal(true);
    },
    toggleMute: (kind: "speaker" | "mic", muted: boolean) => {
      if (kind === "mic") setIsMicMuted(muted);
      else setIsMuted(muted);
    },
    emergencyStopAll: () => {
      executeDeviceAction({ type: "stop_avatar_animations_and_overlays" });
      if (liveSessionRef.current) {
        liveSessionRef.current.stop();
        liveSessionRef.current = null;
        setIsSessionActive(false);
      }
    },
    runNewsBriefing: async (query?: string, category?: string) => {
      try {
        const res = await searchLiveBreakingNews(
          query || "India AI and technology news",
          category
        );
        return (
          res.briefing ||
          (res.articles?.[0]?.summary ?? "Loaded live news intelligence.")
        );
      } catch {
        return "Opened Live News Intelligence feed.";
      }
    },
    runSelfImprovementBriefing: async () => {
      return "Core cognitive memory, voice emotion acting, screen observation, and automation pipelines are active.";
    },
    runGmailVoiceQuery: async (command: string) => {
      setEmailDrafterInstruction(command);
      setShowEmailDrafterModal(true);
      return "Opened AI Email Drafter with your prompt ready, Bhavik.";
    },
  };

  // Creation Studio / Website Preview State
  const [showPreview, setShowPreview] = useState(false);
  const [generatedHtml, setGeneratedHtml] = useState("");
  const [masterPrompt, setMasterPrompt] = useState("");
  const [showMasterPromptModal, setShowMasterPromptModal] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleOpenInNewTab = (html: string) => {
    if (!html) return;
    const blob = new Blob([html], { type: "text/html" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleNexaAutoBuild = async (context: string, imageData?: string) => {
    setAppState("processing");
    const engineerPrompt = `Act as an Elite Prompt Engineer. Analyze this request: "${context}".
Construct a MASTER PROMPT using this EXACT structure:
---
Act as an expert web developer and UI designer.
Build a professional website with the following specifications:
### OBJECTIVE: [Clear goal]
### FEATURES: [List of 5+ features]
### DESIGN REQUIREMENTS: [Elite style, Color, Grid]
### TECH STACK: Standalone HTML (Three.js/Tailwind)
### STRUCTURE: [Detailed page list]
### OUTPUT: Production-ready code, responsive.
---
Wrap it inside [MASTER_PROMPT_START] and [MASTER_PROMPT_END] tags.`;

    try {
      setMessages((prev) => [
        ...prev,
        {
          id: getUUID(),
          sender: "nexa",
          text: "Understood Bhavik! Stage 1: Engineering your Master Prompt...",
        },
      ]);

      const promptResponse = await getNexaResponse(
        engineerPrompt,
        [],
        imageData,
        personalityMode
      );
      const promptMatch = promptResponse.match(
        /\[MASTER_PROMPT_START\]([\s\S]*?)\[MASTER_PROMPT_END\]/
      );

      if (!promptMatch) {
        setMessages((prev) => [
          ...prev,
          { id: getUUID(), sender: "nexa", text: promptResponse },
        ]);
        setAppState("idle");
        return;
      }

      const finalMasterPrompt = promptMatch[1].trim();
      setMasterPrompt(finalMasterPrompt);
      setShowMasterPromptModal(true);

      const builderPrompt = `${finalMasterPrompt}\nReturn ONLY the code inside \`\`\`html blocks.`;
      const codeResponse = await getNexaResponse(builderPrompt, [], imageData);
      const htmlMatch =
        codeResponse.match(/```html\n([\s\S]*?)\n```/) ||
        codeResponse.match(/```([\s\S]*?)```/) ||
        codeResponse.match(/<html>[\s\S]*?<\/html>/i);

      const code = htmlMatch ? htmlMatch[1] || htmlMatch[0] : codeResponse;
      setGeneratedHtml(code);
      setShowPreview(true);

      setMessages((prev) => [
        ...prev,
        {
          id: getUUID(),
          sender: "nexa",
          text: "Bhavik, build complete! Your creation preview is ready.",
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: getUUID(),
          sender: "nexa",
          text: "Hit a snag generating that website, Bhavik. Let's try again!",
        },
      ]);
    } finally {
      setAppState("idle");
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const base64 = (reader.result as string).split(",")[1];
      handleNexaAutoBuild("Visual identity based on this image", base64);
    };
    reader.readAsDataURL(file);
  };

  const handlePublish = (type: "html" | "zip" = "html") => {
    if (!generatedHtml) return;
    if (type === "html") {
      const blob = new Blob([generatedHtml], { type: "text/html" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `nexa_project_${Date.now()}.html`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } else {
      const zip = new JSZip();
      zip.file("index.html", generatedHtml);
      zip.generateAsync({ type: "blob" }).then((content) => {
        const url = URL.createObjectURL(content);
        const a = document.createElement("a");
        a.href = url;
        a.download = `nexa_project_${Date.now()}.zip`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      });
    }
    setMessages((prev) => [
      ...prev,
      {
        id: getUUID(),
        sender: "nexa",
        text: `Exported as ${type.toUpperCase()}! Saved cleanly, Bhavik.`,
      },
    ]);
  };

  const handleTextCommand = useCallback(
    async (finalTranscript: string, attachedImage?: string) => {
      const trimmedText = (finalTranscript || "").trim();
      if (!trimmedText && !attachedImage) {
        setAppState("idle");
        return;
      }

      const effectiveText =
        trimmedText ||
        "Please analyze this image, give me your sharp observations, and provide actionable advice.";
      setMessages((prev) => [
        ...prev,
        {
          id: getUUID(),
          sender: "user",
          text: effectiveText,
          image: attachedImage,
        },
      ]);
      voiceEmotionService.processSpokenText(effectiveText, "user");

      if (isGuidanceViolation(effectiveText)) {
        triggerGuidanceViolation();
        return;
      }

      const lowerTranscript = effectiveText.toLowerCase();

      if (
        lowerTranscript.includes("make a website") ||
        lowerTranscript.includes("build a website") ||
        lowerTranscript.includes("create a website") ||
        lowerTranscript.includes("make a 3d website")
      ) {
        const context =
          effectiveText
            .replace(
              /make a (3d )?website|build a website|create a website/gi,
              ""
            )
            .replace(/on|for|about/i, "")
            .trim() || "modern website";
        handleNexaAutoBuild(context);
        return;
      }

      if (isSessionActive && liveSessionRef.current && !attachedImage) {
        liveSessionRef.current.sendText(effectiveText);
        return;
      }

      setAppState("processing");
      setIsNexaTyping(true);

      // Orchestrator check (news, email drafter, webcam, screen share, browser controls)
      if (!attachedImage && orchestratorCtxRef.current) {
        try {
          const outcome = await orchestrateMasterIntent(
            effectiveText,
            orchestratorCtxRef.current
          );
          if (outcome.handled) {
            typeReplyLikeChatbot(outcome.responseText);
            void speakChatReplyIfEnabled(outcome.responseText, effectiveText);
            return;
          }
        } catch {}
      }

      if (isCompoundOrAutonomousIntent(effectiveText) && !attachedImage) {
        handleAutonomousPipeline(effectiveText);
        return;
      }

      if (!attachedImage && isMemeSearchIntent(effectiveText)) {
        const memeTopic = extractMemeSearchTopic(effectiveText);
        const memeRes = await searchMemesOnline(memeTopic, 3, activePersona.shortName);
        if (memeRes.memes.length > 0) {
          const top = memeRes.memes[0];
          const reactionText =
            top.suggestedReaction ||
            `Haha! Check out "${top.title}" — ${top.punchlineText}`;
          setMessages((prev) => [
            ...prev,
            {
              id: getUUID(),
              sender: "nexa",
              text: reactionText,
              meme: top,
              memes: memeRes.memes,
              activeMemeIndex: 0,
            },
          ]);
          setActiveStageMeme({ memes: memeRes.memes, index: 0 });
          setIsNexaTyping(false);
          setAppState("idle");
          void speakChatReplyIfEnabled(
            reactionText,
            top.laughterTier === "resonant" ? "funny hilarious meme laugh" : "funny meme"
          );
        } else {
          const errReply = `Couldn't pull live memes for "${memeTopic}" right now (${memeRes.error || "no results"}). Drop a meme image here or show one on camera and I'll react straight away!`;
          typeReplyLikeChatbot(errReply);
          void speakChatReplyIfEnabled(errReply, effectiveText);
        }
        return;
      }

      if (!attachedImage) {
        const commandResult = processCommand(effectiveText);
        if (commandResult.deviceAction && commandResult.action) {
          if (commandResult.deviceAction.type === "transcribe_and_sing") {
            const query =
              commandResult.deviceAction.param?.query || effectiveText;
            try {
              const transcribed = await transcribeSongFromGoogleAndYouTube(
                query
              );
              setNotepadContent(
                (prev) =>
                  `=== [SONG TRANSCRIPTION] ${transcribed.songTitle} (${transcribed.artist}) ===\n\n${transcribed.fullLyrics}\n\n` +
                  (prev ? `\n--- Previous Notes ---\n${prev}` : "")
              );
              setShowNotepad(true);
              typeReplyLikeChatbot(transcribed.singingPerformance);
              handleNexaSing(
                transcribed.songTitle,
                transcribed.genre,
                transcribed.singingPerformance,
                true
              );
            } catch {
              typeReplyLikeChatbot("Striking up the chords for Bhavik...");
            }
            return;
          }

          executeDeviceAction(commandResult.deviceAction);
          typeReplyLikeChatbot(commandResult.action);
          void speakChatReplyIfEnabled(commandResult.action, effectiveText);
          return;
        } else if (commandResult.isBrowserAction && commandResult.action) {
          typeReplyLikeChatbot(commandResult.action, () => {
            if (
              commandResult.url &&
              !commandResult.url.startsWith("about:") &&
              !commandResult.url.includes("about:blank")
            ) {
              const a = document.createElement("a");
              a.href = commandResult.url;
              a.target = "_blank";
              a.rel = "noopener noreferrer";
              document.body.appendChild(a);
              a.click();
              document.body.removeChild(a);
            }
          });
          void speakChatReplyIfEnabled(commandResult.action, effectiveText);
          return;
        }
      }

      try {
        let promptToSend = effectiveText;
        if (
          lowerTranscript.includes("start dancing") ||
          lowerTranscript.includes("dance for me") ||
          lowerTranscript.includes("playing music")
        ) {
          setIsDancing(true);
        } else if (
          lowerTranscript.includes("stop dancing") ||
          lowerTranscript.includes("stop music") ||
          lowerTranscript.includes("stop dance")
        ) {
          setIsDancing(false);
        }

        if (
          lowerTranscript.includes("make her shy") ||
          lowerTranscript.includes("blush") ||
          lowerTranscript.includes("you are cute") ||
          lowerTranscript.includes("you look cute") ||
          lowerTranscript.includes("play shy")
        ) {
          triggerShy(8000);
        }

        if (
          lowerTranscript.includes("read notepad") ||
          lowerTranscript.includes("read my notepad")
        ) {
          const contentToRead = notepadContentRef.current.trim();
          promptToSend = contentToRead
            ? `${effectiveText}\n\n[NOTEPAD CONTENT:\n"""\n${contentToRead}\n"""]`
            : `${effectiveText}\n\n[Bhavik's notepad is currently empty.]`;
        }

        let responseText = await getNexaResponse(
          promptToSend,
          messagesRef.current,
          attachedImage,
          personalityMode
        );

        if (responseText.toUpperCase().includes("[VIOLATION]")) {
          triggerGuidanceViolation();
          setIsNexaTyping(false);
          return;
        }

        const notepadRegex = /\[NOTEPAD_START\]([\s\S]*?)\[NOTEPAD_END\]/i;
        const notepadMatch = responseText.match(notepadRegex);
        if (notepadMatch) {
          setNotepadContent(notepadMatch[1].trim());
          setShowNotepad(true);
          responseText =
            responseText.replace(notepadRegex, "").trim() ||
            "Saved directly to your notepad, Bhavik.";
        }

        let singingHandled = false;
        const actionRegex = /<ACTION>([\s\S]*?)<\/ACTION>/i;
        const actionMatch = responseText.match(actionRegex);
        if (actionMatch) {
          try {
            const actionObj = JSON.parse(actionMatch[1].trim());
            if (actionObj.type === "open_app" && actionObj.target) {
              executeDeviceAction({
                type: "launch_app",
                param: actionObj.target,
              });
            } else if (actionObj.type === "sing_song") {
              handleNexaSing(
                actionObj.param?.songTitle || actionObj.target || "Melody",
                actionObj.param?.genre || "pop",
                actionObj.param?.lyrics || ""
              );
              singingHandled = true;
            }
          } catch {}
          responseText = responseText.replace(actionRegex, "").trim();
        }

        if (
          responseText.includes("[KISS_ACTION]") ||
          responseText.includes("[FLYING_KISS]")
        ) {
          handleKiss();
        }

        const cleanResponse = sanitizeSpeechAndFiller(responseText).trim();
        voiceEmotionService.processSpokenText(cleanResponse, "nexa");

        const detectedMood = voiceEmotionService.getCurrentEmotion();
        if (detectedMood === "angry") applyTransientMood("angry");
        else if (detectedMood === "sad" || detectedMood === "crying") applyTransientMood("crying");
        else if (detectedMood === "shy") triggerShy(7000);
        else applyTransientMood("neutral");

        if (
          !singingHandled &&
          (cleanResponse.includes("🎶") || cleanResponse.includes("♫")) &&
          !singingState
        ) {
          handleNexaSing("Nexa's Melody", "pop", cleanResponse);
        }

        typeReplyLikeChatbot(cleanResponse);
        if (!singingHandled) {
          void speakChatReplyIfEnabled(cleanResponse, effectiveText);
        }
      } catch (err: any) {
        setIsNexaTyping(false);
        setAppState("idle");
        typeReplyLikeChatbot(
          `Could not complete your request (${err?.message || "network or API error"}). Please try again.`
        );
      }
    },
    [
      isSessionActive,
      personalityMode,
      activePersona.shortName,
      handleNexaAutoBuild,
      handleAutonomousPipeline,
      executeDeviceAction,
      handleNexaSing,
      handleKiss,
      triggerShy,
      triggerGuidanceViolation,
      typeReplyLikeChatbot,
      speakChatReplyIfEnabled,
      singingState,
    ]
  );

  useEffect(() => {
    return () => {
      if (liveSessionRef.current) {
        try {
          liveSessionRef.current.stop();
        } catch {}
      }
    };
  }, []);

  // Access loading or denied screen
  if (isCheckingAccess) {
    return (
      <div className="h-[100dvh] w-screen bg-[#030508] text-white flex flex-col items-center justify-center gap-3 font-sans">
        <Loader2 size={28} className="animate-spin text-amber-400" />
        <p className="text-xs font-mono tracking-widest uppercase text-white/60">
          Verifying Access...
        </p>
      </div>
    );
  }

  if (accessStatus && !accessStatus.authorized) {
    return (
      <AccessGateModal
        reason={accessStatus.reason}
        message={accessStatus.message}
        needsOwnerSetup={accessStatus.needsOwnerSetup}
        contact={accessStatus.contact || DEFAULT_OWNER_CONTACT}
        isProcessingAutoInvite={isProcessingAutoInvite}
        onAuthorized={(status) => {
          setAccessStatus(status);
          if (status.authorized) {
            applyTargetView(status.targetView);
          }
        }}
      />
    );
  }

  const isOwner = accessStatus?.role === "owner";
  const currentVisibility: AppVisibilityMode =
    accessStatus?.appVisibility || "private";

  return (
    <div className="h-[100dvh] w-screen bg-[#030303] text-white flex flex-col items-center justify-between font-sans relative overflow-hidden m-0 p-0">
      {/* Ambient Emotion Background FX */}
      <CinematicEmotionFX mood={currentMood} isKissing={isKissing} />

      {/* Subtle Tech Grid Background */}
      <div className="absolute inset-0 z-0 pointer-events-none overflow-hidden bg-[#020508]">
        <div
          className="absolute inset-0 opacity-5"
          style={{
            backgroundImage:
              "linear-gradient(rgba(245,158,11,0.2) 1px, transparent 1px), linear-gradient(90deg, rgba(245,158,11,0.2) 1px, transparent 1px)",
            backgroundSize: "40px 40px",
            transform: "perspective(500px) rotateX(60deg) translateY(-100px)",
            maskImage: "linear-gradient(to bottom, transparent, black)",
          }}
        />
      </div>

      {showPermissionModal && (
        <PermissionModal
          errorMessage={permissionError || undefined}
          onClose={() => {
            setShowPermissionModal(false);
            setPermissionError(null);
          }}
        />
      )}

      {/* Floating Timer Widget */}
      <AnimatePresence>
        {timerSecondsLeft !== null && (
          <motion.div
            key="widget-timer"
            initial={{ opacity: 0, y: -20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.95 }}
            className="absolute top-24 left-1/2 -translate-x-1/2 z-30 pointer-events-auto w-[90%] max-w-xs bg-black/60 border border-amber-500/30 backdrop-blur-md rounded-2xl p-4 shadow-[0_0_20px_rgba(245,158,11,0.25)] flex flex-col items-center gap-3"
          >
            <div className="w-full flex justify-between items-center px-1">
              <div className="flex items-center gap-1.5 text-[10px] font-mono tracking-widest text-amber-500/60 uppercase">
                <Clock size={12} className="animate-pulse" />
                Active Timer
              </div>
              <button
                onClick={() => {
                  setTimerSecondsLeft(null);
                  setTimerTotalSeconds(null);
                  setTimerLabel("");
                  setIsTimerActive(false);
                }}
                className="text-white/40 hover:text-red-400 transition-colors p-1"
              >
                <X size={14} />
              </button>
            </div>
            <div className="text-3xl font-mono font-bold tracking-widest text-amber-400">
              {formatTime(timerSecondsLeft)}
            </div>
            {timerTotalSeconds && (
              <div className="w-full h-1.5 bg-white/5 rounded-full overflow-hidden border border-white/10">
                <div
                  className="h-full bg-gradient-to-r from-amber-500 to-orange-500"
                  style={{
                    width: `${(timerSecondsLeft / timerTotalSeconds) * 100}%`,
                  }}
                />
              </div>
            )}
            <div className="flex items-center gap-4 mt-1">
              <button
                onClick={() => setIsTimerActive(!isTimerActive)}
                className="p-2 rounded-full border border-amber-500/20 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20"
              >
                {isTimerActive ? <Pause size={14} /> : <Play size={14} />}
              </button>
              <div className="text-[10px] font-mono text-white/40">
                {timerLabel || "Custom duration"}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Autonomous Pipeline Toast */}
      <AnimatePresence>
        {(isPipelineRunning || pipelineSteps.length > 0) && (
          <motion.div
            key="pipeline-status"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 12 }}
            className="fixed bottom-28 left-4 z-30 bg-[#0b101b]/95 border border-cyan-500/30 rounded-2xl p-3 max-w-xs shadow-2xl backdrop-blur-md"
          >
            <div className="text-[10px] font-mono uppercase tracking-widest text-cyan-300 mb-1.5">
              Autonomous Chain
            </div>
            <div className="space-y-1">
              {pipelineSteps.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center gap-2 text-xs text-white/80"
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      s.status === "completed"
                        ? "bg-emerald-400"
                        : s.status === "error"
                        ? "bg-red-400"
                        : "bg-amber-400 animate-pulse"
                    }`}
                  />
                  <span className="truncate">{s.label}</span>
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Header — Crisp Single-Row Top Bar */}
      <header className="absolute top-0 left-0 w-full flex justify-between items-center gap-2 z-20 shrink-0 px-3 py-2.5 md:px-6 md:py-3 bg-transparent">
        <div className="flex items-center gap-2.5 shrink-0">
          <div
            onClick={() => setShowPersonalitySidebar(true)}
            className="flex items-center gap-2.5 cursor-pointer group select-none"
            title="Click to switch personalities or customize"
          >
            <div
              className={`w-10 h-10 rounded-full bg-gradient-to-tr ${activePersona.accentColor} flex items-center justify-center font-bold text-lg shadow-[0_0_15px_rgba(245,158,11,0.4)] text-black group-hover:scale-105 transition-transform shrink-0`}
            >
              {activePersona.avatarLetter}
            </div>
            <div className="flex flex-col">
              <div className="flex items-center gap-1.5">
                <h1 className="text-lg md:text-xl font-bold tracking-wider text-white group-hover:text-amber-300 transition-colors leading-none">
                  {activePersona.shortName.toUpperCase()}
                </h1>
                <span
                  className={`px-2 py-0.5 rounded-full text-[9px] font-mono font-bold tracking-wider border uppercase leading-tight ${
                    activePersona.gender === "male"
                      ? "bg-cyan-500/20 text-cyan-300 border-cyan-400/50"
                      : "bg-amber-500/20 text-amber-300 border-amber-400/50"
                  }`}
                >
                  {activePersona.badge}
                </span>
              </div>
              <span className="text-[10px] text-white/50 font-mono tracking-tighter mt-0.5">
                {activePersona.gender === "male" ? "MALE VOICE" : "FEMALE VOICE"} • FOR BHAVIK
              </span>
            </div>
          </div>

          <button
            onClick={() => setShowPersonalitySidebar(true)}
            className="cursor-pointer px-3 py-1.5 rounded-full text-[11px] font-mono font-bold tracking-wider flex items-center gap-1.5 border transition-all bg-white/5 hover:bg-white/15 text-white/90 border-white/20 shadow-md hover:scale-105 shrink-0"
            title="Browse all AI personalities list"
          >
            <Compass size={13} className="text-cyan-400" />
            <span className="hidden sm:inline">PERSONALITIES</span>
          </button>
        </div>

        {/* Real-time Clock */}
        <div className="hidden lg:flex flex-col items-center shrink-0 text-center max-w-[165px]">
          <span className="text-xl xl:text-2xl font-mono font-bold text-amber-400 tracking-widest leading-none">
            {currentTime.toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
            })}
          </span>
          <span className="text-[9px] font-mono text-amber-500/45 uppercase tracking-[0.22em] leading-tight mt-0.5">
            {currentTime.toLocaleDateString(undefined, {
              weekday: "long",
              year: "numeric",
              month: "long",
              day: "numeric",
            })}
          </span>
        </div>

        {/* Right Header Toolbar (Single-Row) */}
        <div className="flex items-center gap-1.5 shrink-0">
          <DeviceBatteryIndicator
            onAskComment={() => {
              setShowChat(true);
              handleTextCommand("Nexa, mere phone ki battery aur health kaisi hai? 🔋");
            }}
          />

          {/* Visual Study Board */}
          <button
            id="study-board-btn"
            onClick={() => {
              setShowStudyBoard(!showStudyBoard);
              if (!showStudyBoard && personalityMode !== "sensei") {
                switchPersonalityMode("sensei");
              }
            }}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-full transition-all border shrink-0 cursor-pointer ${
              showStudyBoard
                ? "bg-gradient-to-r from-pink-500 to-rose-500 text-white border-pink-400 shadow-[0_0_20px_rgba(244,63,94,0.7)] scale-105 font-bold"
                : "bg-pink-500/10 hover:bg-pink-500/25 text-pink-300 border-pink-500/40 shadow-[0_0_12px_rgba(244,63,94,0.25)] hover:scale-105"
            }`}
            title="Visual Study Board & Exam Mentor"
          >
            <GraduationCap size={14} className="text-pink-300 shrink-0" />
            <span className="text-[11px] font-semibold tracking-wide hidden md:inline leading-tight">
              Study Board
            </span>
          </button>

          {/* NEXA Cognitive Memory Core */}
          <button
            id="memory-center-btn"
            onClick={() => setShowMemoryCenter(!showMemoryCenter)}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-full transition-all border shrink-0 cursor-pointer ${
              showMemoryCenter
                ? "bg-gradient-to-r from-cyan-500 to-blue-600 text-white border-cyan-400 shadow-[0_0_20px_rgba(6,182,212,0.7)] scale-105 font-bold"
                : "bg-cyan-500/10 hover:bg-cyan-500/25 text-cyan-300 border-cyan-500/40 shadow-[0_0_12px_rgba(6,182,212,0.25)] hover:scale-105"
            }`}
            title="NEXA Cognitive Memory Core"
          >
            <Brain size={14} className="text-cyan-300 shrink-0" />
            <span className="text-[11px] font-semibold tracking-wide hidden md:inline">
              Memory
            </span>
            {totalMemoryCount > 0 && (
              <span className="px-1.5 rounded-full text-[10px] bg-cyan-400/20 text-cyan-200 border border-cyan-400/30 font-mono font-bold">
                {totalMemoryCount}
              </span>
            )}
          </button>

          {/* AI Lead Finder */}
          <button
            id="lead-finder-btn"
            onClick={() => setShowLeadFinder(!showLeadFinder)}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-full transition-all border shrink-0 cursor-pointer ${
              showLeadFinder
                ? "bg-emerald-500 text-black border-emerald-400 shadow-[0_0_20px_rgba(16,185,129,0.7)] scale-105 font-bold"
                : "bg-emerald-500/10 hover:bg-emerald-500/25 text-emerald-400 border-emerald-500/40 shadow-[0_0_12px_rgba(16,185,129,0.25)] hover:scale-105"
            }`}
            title="AI Lead Finder & Outreach Agent"
          >
            <Sparkles size={14} className="text-emerald-300 shrink-0" />
            <span className="text-[11px] font-semibold tracking-wide hidden md:inline leading-tight">
              Lead Finder
            </span>
          </button>

          {/* NEXA Creation Studio */}
          <button
            id="creation-studio-btn"
            onClick={() => setShowCreationStudio(!showCreationStudio)}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-full transition-all border shrink-0 cursor-pointer ${
              showCreationStudio
                ? "bg-amber-500 text-black border-amber-400 shadow-[0_0_20px_rgba(245,158,11,0.7)] scale-105 font-bold"
                : "bg-amber-500/10 hover:bg-amber-500/25 text-amber-400 border-amber-500/40 shadow-[0_0_12px_rgba(245,158,11,0.25)] hover:scale-105"
            }`}
            title="NEXA Creation Studio: Presentations, Thumbnails, Websites, Documents & Proposals"
          >
            <Wand2 size={14} className="text-amber-300 shrink-0" />
            <span className="text-[11px] font-semibold tracking-wide hidden md:inline">
              Studio
            </span>
          </button>

          {/* Active Avatar Character & Videos Matrix Pill */}
          <button
            id="avatar-videos-btn"
            onClick={() => setShowCustomVideoManager(true)}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-full transition-all border shrink-0 cursor-pointer ${
              activeAvatarChar === "pink"
                ? "bg-pink-500/15 hover:bg-pink-500/25 text-pink-200 border-pink-500/50 shadow-[0_0_14px_rgba(236,72,153,0.3)]"
                : activeAvatarChar === "purple"
                ? "bg-purple-500/15 hover:bg-purple-500/25 text-purple-200 border-purple-500/50 shadow-[0_0_14px_rgba(168,85,247,0.3)]"
                : "bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border-amber-500/50 shadow-[0_0_14px_rgba(245,158,11,0.25)]"
            }`}
            title="Avatar Videos Matrix (Looking, Thinking, Talking, Kiss, Crying, Angry)"
          >
            <Film size={14} className="shrink-0" />
            <span className="text-[11px] font-semibold tracking-wide hidden sm:inline">
              {activeAvatarChar === "pink"
                ? "💖 Pink"
                : activeAvatarChar === "purple"
                ? "💜 Purple"
                : "✨ Realistic"}
            </span>
          </button>

          {/* Soundscape Player */}
          <button
            id="soundscape-player-btn"
            onClick={() => setShowSoundscapePlayer(!showSoundscapePlayer)}
            className={`p-2 rounded-full transition-all border border-teal-500/30 shrink-0 cursor-pointer ${
              showSoundscapePlayer
                ? "bg-teal-500 text-black shadow-[0_0_15px_rgba(20,184,166,0.6)]"
                : "bg-white/5 hover:bg-teal-500/20 text-teal-300"
            }`}
            title="Smart Focus & Ambient Soundscapes"
          >
            <CloudRain size={15} />
          </button>

          {/* Bulk WhatsApp */}
          <button
            id="bulk-whatsapp-btn"
            onClick={() => setShowBulkWhatsAppModal(!showBulkWhatsAppModal)}
            className={`p-2 rounded-full transition-all border border-emerald-500/30 shrink-0 cursor-pointer ${
              showBulkWhatsAppModal
                ? "bg-emerald-500 text-black shadow-[0_0_15px_rgba(16,185,129,0.6)]"
                : "bg-white/5 hover:bg-emerald-500/20 text-emerald-400"
            }`}
            title="Bulk WhatsApp Sender"
          >
            <MessageSquare size={15} />
          </button>

          {/* Habits */}
          <button
            id="habits-toggle-btn"
            onClick={() => setShowHabits(!showHabits)}
            className={`p-2 rounded-full transition-all border border-amber-500/20 shrink-0 cursor-pointer ${
              showHabits
                ? "bg-amber-500 text-black"
                : "bg-white/5 hover:bg-amber-500/20 text-amber-400"
            }`}
            title="Habit Tracker"
          >
            <CheckSquare size={15} />
          </button>

          {/* Speaker Mute */}
          <button
            id="mute-toggle-btn"
            onClick={() => setIsMuted(!isMuted)}
            className="p-2 rounded-full bg-white/5 hover:bg-white/10 transition-colors border border-white/10 shrink-0 cursor-pointer"
            title={isMuted ? "Unmute" : "Mute"}
          >
            {isMuted ? (
              <VolumeX size={15} className="opacity-70 text-red-400" />
            ) : (
              <Volume2 size={15} className="opacity-70 text-amber-400" />
            )}
          </button>

          {/* Header Chat Toggle */}
          <button
            id="chat-toggle-header-btn"
            onClick={() => setShowChat((prev) => !prev)}
            className={`p-2 rounded-full transition-all border shrink-0 cursor-pointer ${
              showChat
                ? "bg-amber-500 text-black border-amber-400 shadow-[0_0_15px_rgba(245,158,11,0.6)]"
                : "bg-white/5 hover:bg-amber-500/20 text-amber-400 border-white/10"
            }`}
            title={showChat ? "Close Chat Box" : "Chat with Nexa"}
          >
            <MessageSquare size={15} />
          </button>

          {/* Access / Invite Link & Privacy Lock/Open */}
          <button
            id="access-links-btn"
            onClick={() => {
              if (isOwner) setShowOwnerAccessModal(true);
              else setShowUnlockGateModal(true);
            }}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-full transition-all border shrink-0 cursor-pointer ${
              currentVisibility === "public"
                ? "bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border-emerald-500/40"
                : "bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border-amber-500/40"
            }`}
            title={
              isOwner
                ? `Access Vault (${currentVisibility.toUpperCase()}) — Manage Password & Private Links`
                : "Owner Password Login & Access Settings"
            }
          >
            {isOwner ? (
              currentVisibility === "public" ? (
                <Globe size={14} className="shrink-0" />
              ) : (
                <KeyRound size={14} className="shrink-0" />
              )
            ) : (
              <Link2 size={14} className="shrink-0" />
            )}
            <span className="text-[11px] font-semibold tracking-wide hidden 2xl:inline">
              {isOwner ? "Access" : "Owner"}
            </span>
          </button>

          {/* One-Click Password Barrier Lock Button */}
          <button
            id="lock-session-btn"
            onClick={() => {
              void logoutAccess();
            }}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 border border-rose-500/40 transition-all shrink-0 cursor-pointer"
            title="Lock Session & Show Password Barrier"
          >
            <Lock size={14} className="shrink-0" />
            <span className="text-[11px] font-semibold tracking-wide hidden sm:inline">
              Lock
            </span>
          </button>

          {/* More AI Utilities Popover (Briefings, Email Drafter, News, Screen Audit) */}
          <div className="relative shrink-0">
            <button
              id="more-tools-btn"
              onClick={() => setShowToolsMenu((prev) => !prev)}
              className={`p-2 rounded-full transition-all border cursor-pointer ${
                showToolsMenu
                  ? "bg-amber-500 text-black border-amber-400"
                  : "bg-white/5 hover:bg-white/15 text-amber-300 border-white/15"
              }`}
              title="More Tools: Briefings, Draft Email, Live News & Screen Audit"
            >
              <LayoutGrid size={15} />
            </button>

            {showToolsMenu && (
              <>
                <div
                  className="fixed inset-0 z-30"
                  onClick={() => setShowToolsMenu(false)}
                />
                <div className="absolute right-0 mt-2 w-52 rounded-2xl border border-white/15 bg-[#0b101b]/95 backdrop-blur-xl shadow-2xl p-2 z-40 flex flex-col gap-1">
                  <button
                    onClick={() => {
                      setShowToolsMenu(false);
                      setBriefingsInitialTab("briefings");
                      setShowBriefingsModal(true);
                    }}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-amber-200 hover:bg-amber-500/15 transition-colors text-left cursor-pointer"
                  >
                    <Sun size={15} className="text-amber-400" />
                    Briefings & Research
                  </button>
                  <button
                    onClick={() => {
                      setShowToolsMenu(false);
                      setShowEmailDrafterModal(true);
                    }}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-violet-200 hover:bg-violet-500/15 transition-colors text-left cursor-pointer"
                  >
                    <Mail size={15} className="text-violet-400" />
                    AI Email Drafter
                  </button>
                  <button
                    onClick={() => {
                      setShowToolsMenu(false);
                      setShowNewsModal(true);
                    }}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-sky-200 hover:bg-sky-500/15 transition-colors text-left cursor-pointer"
                  >
                    <Newspaper size={15} className="text-sky-400" />
                    Live News Intelligence
                  </button>
                  <button
                    onClick={() => {
                      setShowToolsMenu(false);
                      setShowScreenAuditModal(true);
                    }}
                    className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium text-emerald-200 hover:bg-emerald-500/15 transition-colors text-left cursor-pointer"
                  >
                    <Eye size={15} className="text-emerald-400" />
                    Screen Observer & Audit
                  </button>
                </div>
              </>
            )}
          </div>

          {messages.length > 0 && (
            <button
              id="clear-chat-btn"
              onClick={() => {
                setMessages([]);
                resetNexaSession();
              }}
              className="p-2 rounded-full bg-white/5 hover:bg-red-500/20 hover:text-red-400 transition-colors border border-white/10 shrink-0 cursor-pointer"
              title="Clear Chat History"
            >
              <Trash2 size={15} className="opacity-70" />
            </button>
          )}
        </div>
      </header>

      {/* Main Content — Centered 16:9 Stage Framed Cleanly Between Header and Footer */}
      <main className="relative flex-1 w-full h-full flex items-center justify-center z-10 overflow-hidden pt-14 pb-[72px] px-3 sm:px-6 pointer-events-none">
        {/* Left Status Indicator */}
        <div className="hidden xl:flex absolute top-1/2 -translate-y-1/2 left-6 2xl:left-10 z-20 pointer-events-none">
          <AnimatePresence>
            {appState === "processing" && (
              <motion.div
                key="nexa-state-processing"
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -20 }}
                className="flex flex-col gap-1"
              >
                <div className="flex items-center gap-2 text-amber-400 text-sm font-bold tracking-widest uppercase">
                  <Loader2 size={16} className="animate-spin" />
                  {isSessionActive ? "Syncing Systems..." : "Thinking..."}
                </div>
                <div className="text-[10px] text-amber-500/40 font-mono animate-pulse">
                  Nexa is gathering data layers...
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Center 16:9 Avatar Visualizer & Persistent Kiss Overlay */}
        <div className="relative w-full h-full flex items-center justify-center pointer-events-none z-10">
          <Visualizer
            state={appState}
            mood={currentMood}
            isKissing={isKissing}
            isShy={isShy}
            showMemeVideo={showMemeVideo}
            isDancing={isDancing}
            isSinging={singingState?.isSinging}
            isSpeaking={appState === "speaking"}
            songTitle={singingState?.songTitle}
            audioEnergy={audioEnergy}
            onStopAnimation={() => {
              setIsDancing(false);
              stopNexaSing();
              stopAllPCM();
            }}
            onDismissMeme={() => setShowMemeVideo(false)}
            onKissEnd={() => {
              if (kissTimerRef.current) {
                clearTimeout(kissTimerRef.current);
                kissTimerRef.current = null;
              }
              setIsKissing(false);
              setIsKissEffectEnabled(false);
            }}
            onDismissShy={() => setIsShy(false)}
            onOpenVideoManager={() => setShowCustomVideoManager(true)}
          />
        </div>

        {/* Right Status Indicator (Vertically Centered in Right Margin) */}
        <div className="hidden xl:flex absolute top-1/2 -translate-y-1/2 right-6 2xl:right-10 z-20 pointer-events-none">
          <AnimatePresence>
            {appState === "listening" && (
              <motion.div
                key="nexa-state-listening"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 20 }}
                className="flex items-center gap-2 text-orange-400/80 text-sm italic"
              >
                <div className="w-2 h-2 rounded-full bg-orange-400 animate-pulse" />
                Nexa is listening...
              </motion.div>
            )}
            {!isSessionActive && appState === "idle" && (
              <motion.div
                key="nexa-state-connect-hint"
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 20 }}
                className="flex items-center gap-2 text-amber-400/50 text-xs font-mono tracking-[0.22em] uppercase"
              >
                <div className="w-1.5 h-1.5 rounded-full bg-amber-400/50" />
                Tap Connect to Begin
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </main>

      {/* Bottom Controls — Single Centered Horizontal Row */}
      <footer className="absolute bottom-0 left-0 w-full flex items-center justify-center pb-3 md:pb-4 z-20 shrink-0 px-3">
        <div className="flex items-center justify-center gap-2 md:gap-2.5 max-w-full overflow-x-auto scrollbar-hide px-2 py-1">
          <button
            id="chat-with-nexa-btn"
            onClick={() => setShowChat((prev) => !prev)}
            className={`
              shrink-0 group relative flex items-center gap-2 px-4 py-2.5 md:px-5 md:py-3 rounded-full font-bold tracking-wider transition-all duration-300 shadow-2xl border cursor-pointer
              ${
                showChat
                  ? "bg-amber-500 text-black border-amber-400 shadow-[0_0_25px_rgba(245,158,11,0.7)] scale-105"
                  : "bg-amber-500/10 text-amber-400 border-amber-500/30 hover:bg-amber-500/20 hover:scale-105"
              }
            `}
            title={showChat ? "Close Chat Box" : "Chat with Nexa"}
          >
            <MessageSquare
              size={18}
              className={showChat ? "fill-black" : "group-hover:scale-110 transition-transform"}
            />
            <span className="text-[11px] uppercase font-bold tracking-widest hidden sm:inline leading-tight text-left">
              {showChat ? "CHAT ACTIVE" : "CHAT WITH NEXA"}
            </span>
          </button>

          <button
            onClick={() => toggleListening("none")}
            className={`
              shrink-0 group relative flex items-center gap-2.5 px-5 py-2.5 md:px-7 md:py-3 rounded-full font-bold tracking-widest transition-all duration-300 shadow-2xl cursor-pointer
              ${
                isSessionActive
                  ? "bg-amber-500/20 text-amber-400 border border-amber-500/50 hover:bg-amber-500/30"
                  : "bg-amber-500/10 text-amber-400 border border-amber-500/30 hover:bg-amber-500/20 hover:scale-105"
              }
            `}
          >
            {isSessionActive ? (
              <>
                <div className="relative">
                  <MicOff size={18} />
                  <motion.div
                    animate={{ scale: [1, 1.5, 1], opacity: [0.5, 0, 0.5] }}
                    transition={{ duration: 2, repeat: Infinity }}
                    className="absolute inset-0 rounded-full bg-amber-400/20"
                  />
                </div>
                <span className="text-xs md:text-sm">END SESSION</span>
              </>
            ) : (
              <>
                <Mic size={18} className="group-hover:animate-pulse" />
                <span className="text-xs md:text-sm">START CONNECTION</span>
              </>
            )}
          </button>

          <button
            onClick={() => toggleListening("camera")}
            className={`shrink-0 p-3 md:p-3.5 rounded-full transition-all border shadow-2xl cursor-pointer ${
              visionMode === "camera"
                ? "bg-amber-500 text-black border-amber-500"
                : "bg-white/5 border-white/10 hover:bg-amber-500/20 text-amber-400/70"
            }`}
            title="Start Conversation (Camera)"
          >
            <Camera size={18} />
          </button>

          <button
            onClick={() => toggleListening("screen")}
            className={`shrink-0 p-3 md:p-3.5 rounded-full transition-all border shadow-2xl cursor-pointer ${
              visionMode === "screen"
                ? "bg-amber-500 text-black border-amber-500"
                : "bg-white/5 border-white/10 hover:bg-amber-500/20 text-amber-400/70"
            }`}
            title="Start Screen Conversation"
          >
            <Monitor size={18} />
          </button>

          <button
            onClick={() => setShowNotepad((prev) => !prev)}
            className={`shrink-0 p-3 md:p-3.5 rounded-full transition-all border shadow-2xl cursor-pointer ${
              showNotepad
                ? "bg-amber-500 text-black border-amber-500 shadow-[0_0_20px_rgba(245,158,11,0.5)] scale-105"
                : "bg-white/5 border-white/10 hover:bg-amber-500/20 hover:border-amber-500/50 text-amber-400"
            }`}
            title="Nexa's Personal Notepad"
            id="nexa-personal-notepad-btn"
          >
            <Notebook size={18} />
          </button>

          <button
            onClick={toggleMicListening}
            className={`shrink-0 p-3 md:p-3.5 rounded-full transition-all border shadow-2xl relative cursor-pointer ${
              isMicMuted
                ? "bg-rose-500/25 text-rose-400 border-rose-500/70 shadow-[0_0_20px_rgba(244,63,94,0.4)] scale-105 hover:bg-rose-500/35"
                : "bg-white/5 border-white/10 hover:bg-amber-500/20 hover:border-amber-500/50 text-amber-400"
            }`}
            title={
              isMicMuted
                ? "Microphone Paused — Click to resume listening"
                : "Microphone Active — Click to pause mic input"
            }
          >
            {isMicMuted ? (
              <>
                <MicOff size={18} className="text-rose-400" />
                <span className="absolute -top-1 -right-1 flex h-2.5 w-2.5">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-rose-500"></span>
                </span>
              </>
            ) : (
              <Mic size={18} />
            )}
          </button>

          {/* Multi-Personality Mode Selector Pill */}
          <div className="shrink-0 flex items-center bg-black/50 backdrop-blur-xl border border-white/10 p-1 rounded-full shadow-2xl gap-0.5">
            <button
              onClick={() => switchPersonalityMode("default")}
              className={`shrink-0 flex items-center gap-1.5 px-2.5 py-2 rounded-full text-[11px] font-semibold transition-all cursor-pointer ${
                personalityMode === "default"
                  ? "bg-amber-500 text-black font-bold shadow-[0_0_15px_rgba(245,158,11,0.5)] scale-105"
                  : "text-amber-300/70 hover:text-amber-300 hover:bg-amber-500/10"
              }`}
            >
              <Sparkles size={13} />
              <span className="tracking-wide hidden sm:inline">NEXA</span>
            </button>

            <button
              onClick={() => switchPersonalityMode("zoya")}
              className={`shrink-0 flex items-center gap-1.5 px-2.5 py-2 rounded-full text-[11px] font-semibold transition-all cursor-pointer ${
                personalityMode === "zoya"
                  ? "bg-gradient-to-r from-fuchsia-500 to-pink-500 text-white font-bold shadow-[0_0_18px_rgba(217,70,239,0.7)] scale-105"
                  : "text-fuchsia-300/70 hover:text-fuchsia-300 hover:bg-fuchsia-500/10"
              }`}
            >
              <Sparkles size={13} />
              <span className="tracking-wide">ZOYA</span>
            </button>

            <button
              onClick={() => switchPersonalityMode("oliviya")}
              className={`shrink-0 flex items-center gap-1.5 px-2.5 py-2 rounded-full text-[11px] font-semibold transition-all cursor-pointer ${
                personalityMode === "oliviya"
                  ? "bg-gradient-to-r from-violet-500 to-pink-500 text-white font-bold shadow-[0_0_18px_rgba(236,72,153,0.7)] scale-105"
                  : "text-pink-300/70 hover:text-pink-300 hover:bg-pink-500/10"
              }`}
            >
              <Sparkles size={13} />
              <span className="tracking-wide">OLIVIYA</span>
            </button>

            <button
              onClick={() => {
                switchPersonalityMode("sensei");
                setShowStudyBoard(true);
              }}
              className={`shrink-0 flex items-center gap-1.5 px-2.5 py-2 rounded-full text-[11px] font-semibold transition-all cursor-pointer ${
                personalityMode === "sensei"
                  ? "bg-gradient-to-r from-pink-500 to-rose-500 text-white font-bold shadow-[0_0_18px_rgba(244,63,94,0.7)] scale-105"
                  : "text-pink-300/70 hover:text-pink-300 hover:bg-pink-500/10"
              }`}
            >
              <GraduationCap size={13} className={personalityMode === "sensei" ? "text-amber-200" : ""} />
              <span className="tracking-wide">SENSEI</span>
            </button>

            <button
              onClick={() => switchPersonalityMode("elon")}
              className={`shrink-0 flex items-center gap-1.5 px-2.5 py-2 rounded-full text-[11px] font-semibold transition-all cursor-pointer ${
                personalityMode === "elon"
                  ? "bg-cyan-400 text-black font-bold shadow-[0_0_18px_rgba(6,182,212,0.7)] scale-105"
                  : "text-cyan-300/70 hover:text-cyan-300 hover:bg-cyan-500/10"
              }`}
            >
              <Rocket size={13} className={personalityMode === "elon" ? "animate-pulse" : ""} />
              <span className="tracking-wide">ELON</span>
            </button>

            <button
              onClick={() => switchPersonalityMode("jobs")}
              className={`shrink-0 flex items-center gap-1.5 px-2.5 py-2 rounded-full text-[11px] font-semibold transition-all cursor-pointer ${
                personalityMode === "jobs"
                  ? "bg-slate-200 text-black font-bold shadow-[0_0_15px_rgba(255,255,255,0.4)] scale-105"
                  : "text-slate-300/70 hover:text-slate-200 hover:bg-white/10"
              }`}
            >
              <Sparkles size={13} />
              <span className="tracking-wide hidden sm:inline">JOBS</span>
            </button>

            <button
              onClick={() => switchPersonalityMode("altman")}
              className={`shrink-0 flex items-center gap-1.5 px-2.5 py-2 rounded-full text-[11px] font-semibold transition-all cursor-pointer ${
                personalityMode === "altman"
                  ? "bg-emerald-400 text-black font-bold shadow-[0_0_15px_rgba(52,211,153,0.5)] scale-105"
                  : "text-emerald-300/70 hover:text-emerald-300 hover:bg-emerald-500/10"
              }`}
            >
              <Zap size={13} />
              <span className="tracking-wide hidden sm:inline">ALTMAN</span>
            </button>

            <button
              onClick={() => setShowPersonalitySidebar(true)}
              className="shrink-0 flex items-center gap-1.5 px-2.5 py-2 rounded-full text-[11px] font-semibold text-white/90 hover:text-white bg-white/5 hover:bg-white/15 border border-white/10 transition-all shadow-sm hover:scale-105 cursor-pointer"
            >
              <Compass size={13} className="text-cyan-400" />
              <span className="tracking-wide font-mono font-bold">ALL</span>
            </button>
          </div>

          <input
            type="file"
            ref={fileInputRef}
            className="hidden"
            accept="image/*"
            onChange={handleFileUpload}
          />
        </div>
      </footer>

      {/* Floating Camera Preview Widget */}
      <AnimatePresence>
        {visionMode === "camera" && (
          <motion.div
            key="widget-camera-floating-preview"
            initial={{ opacity: 0, scale: 0.8, y: 50 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.8, y: 50 }}
            className="fixed bottom-24 right-4 md:right-12 z-[90] w-64 h-48 bg-slate-950/75 backdrop-blur-md border border-white/10 rounded-2xl shadow-2xl overflow-hidden flex flex-col"
          >
            <div className="flex items-center justify-between px-3 py-2 border-b border-white/5 bg-black/40">
              <span className="text-[10px] font-mono font-bold tracking-wider text-amber-400">
                NEXA CAM: {cameraFacing === "user" ? "FRONT" : "REAR"}
              </span>
              <div className="flex items-center gap-1">
                <button
                  onClick={async () => {
                    const nextState = !isFlashlightOn;
                    const ok = await DeviceManager.toggleFlashlight(nextState);
                    if (ok) setIsFlashlightOn(nextState);
                  }}
                  className={`p-1 rounded border ${
                    isFlashlightOn
                      ? "bg-amber-500 text-black border-amber-500"
                      : "bg-white/5 border-white/10 text-white/60"
                  }`}
                >
                  <Zap size={12} />
                </button>
                <button
                  onClick={async () => {
                    const nextFacing =
                      cameraFacing === "user" ? "environment" : "user";
                    if (liveSessionRef.current) {
                      await liveSessionRef.current.switchCamera(nextFacing);
                      setCameraFacing(nextFacing);
                    }
                  }}
                  className="p-1 rounded bg-white/5 border border-white/10 text-white/60"
                >
                  <RefreshCw size={12} />
                </button>
                <button
                  onClick={() => toggleListening("camera")}
                  className="p-1 rounded bg-white/5 border border-white/10 text-white/60 hover:text-red-400"
                >
                  <X size={12} />
                </button>
              </div>
            </div>
            <div className="flex-1 bg-black/90 relative flex items-center justify-center">
              {cameraStream ? (
                <video
                  ref={(el) => {
                    if (el && el.srcObject !== cameraStream) {
                      el.srcObject = cameraStream;
                      el.play().catch(() => {});
                    }
                  }}
                  autoPlay
                  playsInline
                  muted
                  className={`w-full h-full object-cover ${
                    cameraFacing === "user" ? "scale-x-[-1]" : ""
                  }`}
                />
              ) : (
                <Loader2 size={20} className="animate-spin text-amber-500" />
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating Stage Meme Card Overlay (during Live Voice or Meme Browse) */}
      <AnimatePresence>
        {activeStageMeme && activeStageMeme.memes[activeStageMeme.index] && !showChat && (
          <motion.div
            key="widget-stage-meme-card"
            initial={{ opacity: 0, y: 16, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.97 }}
            transition={{ duration: 0.18 }}
            className="fixed bottom-24 left-3 sm:left-6 z-[85] w-[calc(100vw-1.5rem)] max-w-sm pointer-events-auto"
          >
            <MemeCard
              compact
              meme={activeStageMeme.memes[activeStageMeme.index]}
              totalCount={activeStageMeme.memes.length}
              currentIndex={activeStageMeme.index}
              onClose={() => setActiveStageMeme(null)}
              onNext={() => {
                const nextIdx =
                  (activeStageMeme.index + 1) % activeStageMeme.memes.length;
                setActiveStageMeme({ ...activeStageMeme, index: nextIdx });
                const nextMeme = activeStageMeme.memes[nextIdx];
                if (nextMeme?.suggestedReaction) {
                  if (isSessionActive && liveSessionRef.current) {
                    liveSessionRef.current.sendText(
                      `React briefly and laugh naturally to the next meme: "${nextMeme.title}". Setup: ${nextMeme.setupText}. Punchline: ${nextMeme.punchlineText}.`
                    );
                  } else {
                    void speakChatReplyIfEnabled(
                      nextMeme.suggestedReaction,
                      nextMeme.laughterTier === "resonant" ? "hilarious meme laugh" : "funny meme"
                    );
                  }
                }
              }}
              onRoast={(m) => {
                const roastPrompt = `Roast this meme playfully and laugh at the punchline: "${m.title}" — ${m.setupText} / ${m.punchlineText}`;
                if (isSessionActive && liveSessionRef.current) {
                  liveSessionRef.current.sendText(roastPrompt);
                } else {
                  setShowChat(true);
                  void handleTextCommand(roastPrompt);
                }
              }}
              onReactVoice={(m) => {
                const line =
                  m.suggestedReaction ||
                  `Haha! ${m.setupText}... ${m.punchlineText}`;
                if (isSessionActive && liveSessionRef.current) {
                  liveSessionRef.current.sendText(
                    `React aloud naturally to this meme: "${m.title}". Setup: ${m.setupText}. Punchline: ${m.punchlineText}.`
                  );
                } else {
                  void speakChatReplyIfEnabled(
                    line,
                    m.laughterTier === "resonant" ? "hilarious meme laugh" : "funny meme"
                  );
                }
              }}
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Modals & Drawers */}
      <AnimatePresence>
        {showHabits && (
          <motion.div
            key="modal-habit-tracker"
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="fixed inset-0 flex items-center justify-center z-50 p-6"
          >
            <div
              className="absolute inset-0 bg-black/60 backdrop-blur-sm"
              onClick={() => setShowHabits(false)}
            />
            <div className="relative z-10 w-full max-w-md">
              <HabitTracker habits={habits} setHabits={setHabits} />
              <button
                onClick={() => setShowHabits(false)}
                className="absolute -top-4 -right-4 p-2 bg-amber-500 text-black rounded-full shadow-xl"
              >
                <X size={18} />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <Notepad
        isOpen={showNotepad}
        onClose={() => setShowNotepad(false)}
        content={notepadContent}
        onChange={setNotepadContent}
        activePersonaName={activePersona.shortName}
        onSpeakReply={(txt) => void speakChatReplyIfEnabled(txt, "Notepad collaboration")}
        onAskOliviya={async ({ content: noteBody, instruction, mode }) => {
          const userLabel = `[Notepad • ${mode.toUpperCase()}] ${instruction}`;
          setMessages((prev) => [
            ...prev,
            { id: getUUID(), sender: "user", text: userLabel },
          ]);
          const composedPrompt = `[ACTIVE WORKSPACE NOTEPAD HUB • MODE: ${mode.toUpperCase()}]
CONTENT IN NOTEPAD:
"""
${noteBody || "(empty)"}
"""

BHAVIK'S INSTRUCTION:
${instruction}

Respond clearly and directly in character. Whenever proposing updated or new code/prompt/notes for the Notepad, place the complete replacement content inside [NOTEPAD_START] and [NOTEPAD_END] tags.`;

          const rawReply = await getNexaResponse(
            composedPrompt,
            messagesRef.current,
            undefined,
            personalityMode,
            { throwOnError: true, notepadMode: mode }
          );

          const notepadRegex = /\[NOTEPAD_START\]([\s\S]*?)\[NOTEPAD_END\]/i;
          const tagMatch = rawReply.match(notepadRegex);
          let suggestedContent: string | null = tagMatch ? tagMatch[1].trim() : null;
          if (!suggestedContent && mode === "code") {
            const fenceMatch = rawReply.match(/```(?:\w+)?\n([\s\S]*?)```/);
            if (fenceMatch && fenceMatch[1].trim().length > 10) {
              suggestedContent = fenceMatch[1].trim();
            }
          }

          const cleanReply = sanitizeSpeechAndFiller(
            rawReply.replace(notepadRegex, "").trim() ||
              (suggestedContent
                ? "Prepared an updated version for your Notepad! Click Replace or Append to apply it."
                : rawReply)
          );

          setMessages((prev) => [
            ...prev,
            { id: getUUID(), sender: "nexa", text: cleanReply },
          ]);
          void speakChatReplyIfEnabled(cleanReply, instruction);

          return {
            replyText: cleanReply,
            suggestedContent,
          };
        }}
      />

      <CornerChatBox
        isOpen={showChat}
        onClose={() => setShowChat(false)}
        messages={messages}
        onSendMessage={handleTextCommand}
        isNexaTyping={isNexaTyping}
        typingMessageId={typingMessageId}
        onClearChat={() => {
          setMessages([]);
          resetNexaSession();
        }}
        activePersona={activePersona}
        isSessionActive={isSessionActive}
        autoSpeakChat={autoSpeakChat}
        onToggleAutoSpeakChat={() => {
          setAutoSpeakChat((prev) => {
            const next = !prev;
            try {
              localStorage.setItem("nexa_auto_speak_chat", String(next));
            } catch {}
            if (!next) {
              stopAllPCM();
              setAppState((s) => (s === "speaking" ? "idle" : s));
            }
            return next;
          });
        }}
        onCycleMessageMeme={(msgId) => {
          let nextMeme: MemeResult | null = null;
          setMessages((prev) =>
            prev.map((m) => {
              if (m.id !== msgId || !m.memes || m.memes.length < 2) return m;
              const nextIdx = ((m.activeMemeIndex || 0) + 1) % m.memes.length;
              nextMeme = m.memes[nextIdx];
              return { ...m, activeMemeIndex: nextIdx, meme: nextMeme };
            })
          );
          if (nextMeme && (nextMeme as MemeResult).suggestedReaction) {
            const nm = nextMeme as MemeResult;
            void speakChatReplyIfEnabled(
              nm.suggestedReaction || nm.punchlineText,
              nm.laughterTier === "resonant" ? "hilarious meme laugh" : "funny meme"
            );
          }
        }}
        onRoastMeme={(m) => {
          void handleTextCommand(
            `Roast this meme playfully and laugh at it: "${m.title}" — ${m.setupText} / ${m.punchlineText}`
          );
        }}
        onReactMemeVoice={(m) => {
          const line =
            m.suggestedReaction ||
            `Haha! ${m.setupText}... ${m.punchlineText}`;
          void speakChatReplyIfEnabled(
            line,
            m.laughterTier === "resonant" ? "hilarious meme laugh" : "funny meme"
          );
        }}
      />

      {/* Master Prompt Modal */}
      <AnimatePresence>
        {showMasterPromptModal && (
          <motion.div
            key="modal-master-prompt"
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            className="fixed inset-0 z-[1000] flex items-center justify-center p-4"
          >
            <div
              className="absolute inset-0 bg-black/80 backdrop-blur-md"
              onClick={() => setShowMasterPromptModal(false)}
            />
            <div className="relative bg-[#111] border border-amber-500/30 rounded-3xl w-full max-w-2xl overflow-hidden shadow-2xl p-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="font-bold text-amber-100 tracking-wider text-sm">
                  NEXA MASTER PROMPT
                </h3>
                <button
                  onClick={() => setShowMasterPromptModal(false)}
                  className="text-white/40 hover:text-white"
                >
                  <X size={20} />
                </button>
              </div>
              <div className="bg-black/50 rounded-xl p-4 border border-white/5 font-mono text-xs text-white/80 h-[280px] overflow-y-auto whitespace-pre-wrap">
                {masterPrompt}
              </div>
              <div className="flex gap-3 mt-4">
                <button
                  onClick={() => {
                    navigator.clipboard?.writeText(masterPrompt).catch(() => {});
                    setShowMasterPromptModal(false);
                  }}
                  className="flex-1 py-2.5 bg-amber-500 text-black font-bold rounded-xl text-xs"
                >
                  COPY PROMPT
                </button>
                <button
                  onClick={() => setShowMasterPromptModal(false)}
                  className="flex-1 py-2.5 bg-white/5 text-white/70 font-bold rounded-xl border border-white/10 text-xs"
                >
                  CLOSE
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Website Preview Modal */}
      <AnimatePresence>
        {showPreview && (
          <motion.div
            key="modal-website-preview"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] bg-black flex flex-col pt-16"
          >
            <div className="absolute top-4 right-6 flex items-center gap-3 z-[110]">
              <button
                onClick={() => handleOpenInNewTab(generatedHtml)}
                className="px-3 py-1.5 bg-blue-500 text-white rounded-full font-bold text-xs"
              >
                OPEN IN TAB
              </button>
              <button
                onClick={() => handlePublish("html")}
                className="flex items-center gap-1 px-3 py-1.5 bg-amber-500 text-black rounded-full font-bold text-xs"
              >
                <Download size={14} /> HTML
              </button>
              <button
                onClick={() => handlePublish("zip")}
                className="flex items-center gap-1 px-3 py-1.5 bg-amber-400 text-black rounded-full font-bold text-xs"
              >
                <FolderArchive size={14} /> ZIP
              </button>
              <button
                onClick={() => setShowPreview(false)}
                className="p-2 bg-white/10 text-white rounded-full"
              >
                <X size={18} />
              </button>
            </div>
            <iframe
              srcDoc={generatedHtml}
              className="w-full h-full border-none bg-white"
              title="Website Preview"
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Action Confirmation Modal */}
      <AnimatePresence>
        {pendingConfirm && (
          <motion.div
            key="modal-action-confirm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[1100] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          >
            <div className="w-full max-w-md rounded-2xl bg-[#0e1422] border border-amber-500/30 p-5 text-white shadow-2xl space-y-4">
              <div className="flex items-center gap-2.5 text-amber-300">
                <AlertTriangle size={20} />
                <h3 className="font-bold text-sm uppercase tracking-wider">
                  Confirm Action: {pendingConfirm.target}
                </h3>
              </div>
              <p className="text-xs text-white/75 whitespace-pre-wrap leading-relaxed">
                {pendingConfirm.description}
              </p>
              <div className="flex gap-2.5">
                <button
                  onClick={() => {
                    pendingConfirm.resolve(true);
                    setPendingConfirm(null);
                  }}
                  className="flex-1 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-bold text-xs"
                >
                  Confirm
                </button>
                <button
                  onClick={() => {
                    pendingConfirm.resolve(false);
                    setPendingConfirm(null);
                  }}
                  className="flex-1 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold text-xs"
                >
                  Cancel
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Owner Unlock Gate Popup (for guests wanting owner vault) */}
      {showUnlockGateModal && (
        <AccessGateModal
          reason="unauthenticated"
          needsOwnerSetup={Boolean(accessStatus?.needsOwnerSetup)}
          contact={accessStatus?.contact || DEFAULT_OWNER_CONTACT}
          initialTab="owner"
          onClose={() => setShowUnlockGateModal(false)}
          onAuthorized={(status) => {
            setAccessStatus(status);
            setShowUnlockGateModal(false);
            if (status.role === "owner") {
              setShowOwnerAccessModal(true);
            }
          }}
        />
      )}

      {/* Owner Access Vault & Expiring Invite Links Modal */}
      <OwnerAccessModal
        isOpen={showOwnerAccessModal}
        onClose={() => setShowOwnerAccessModal(false)}
        appVisibility={currentVisibility}
        onVisibilityChange={(visibility) => {
          setAccessStatus((prev) =>
            prev ? { ...prev, appVisibility: visibility } : prev
          );
        }}
      />

      {/* Cognitive Briefings & Research Loops */}
      <CognitiveBriefingsModal
        isOpen={showBriefingsModal}
        onClose={() => setShowBriefingsModal(false)}
        initialTab={briefingsInitialTab}
        onSpeakBriefing={(text) => {
          setShowChat(true);
          setMessages((prev) => [
            ...prev,
            { id: getUUID(), sender: "nexa", text },
          ]);
        }}
      />

      {/* AI Email Drafter Modal */}
      <EmailDrafterModal
        isOpen={showEmailDrafterModal}
        onClose={() => setShowEmailDrafterModal(false)}
        initialInstruction={emailDrafterInstruction}
        onSaveToNotepad={(formattedDraft) => {
          setNotepadContent((prev) =>
            prev ? `${prev}\n\n${formattedDraft}` : formattedDraft
          );
          setShowNotepad(true);
        }}
      />

      {/* News Intelligence Modal */}
      <NewsIntelligenceModal
        isOpen={showNewsModal}
        onClose={() => setShowNewsModal(false)}
      />

      {/* Screen Observer & Website Audit Modal */}
      <ScreenAuditModal
        isOpen={showScreenAuditModal}
        onClose={() => setShowScreenAuditModal(false)}
        isScreenShareActive={visionMode === "screen"}
        onStartScreenShare={() => toggleListening("screen")}
      />

      {/* Settings Modal */}
      <SettingsModal
        isOpen={showSettings}
        onClose={() => setShowSettings(false)}
        voicePitch={voicePitch}
        onPitchChange={handlePitchChange}
        selectedVoice={voiceName}
        onVoiceChange={handleVoiceChange}
        isDancing={isDancing}
        onToggleTestDance={() => setIsDancing(!isDancing)}
        personalityMode={personalityMode}
        onPersonalityModeChange={switchPersonalityMode}
        isKissEffectEnabled={isKissEffectEnabled}
        onToggleKissEffectEnabled={handleToggleKissEffectEnabled}
        isKissOverlayActive={isKissing && isKissEffectEnabled}
        onToggleKissOverlayActive={() => handleKiss("toggle")}
        kissAnimationType={kissAnimationType}
        onChangeKissAnimationType={handleKissAnimationTypeChange}
      />

      <LeadFinderModal
        isOpen={showLeadFinder}
        onClose={() => setShowLeadFinder(false)}
      />

      <CreationStudioModal
        isOpen={showCreationStudio}
        onClose={() => setShowCreationStudio(false)}
        initialTab={creationStudioTab}
        onContextSync={(type, topic, details) => {
          if (liveSessionRef.current) {
            liveSessionRef.current.syncStudioContext(type, topic, details);
          }
        }}
      />

      <BulkWhatsAppModal
        isOpen={showBulkWhatsAppModal}
        onClose={() => setShowBulkWhatsAppModal(false)}
        initialNumbers={bulkWhatsAppNumbers}
        initialMessage={bulkWhatsAppMsg}
      />

      <SoundscapePlayer
        isOpen={showSoundscapePlayer}
        onClose={() => setShowSoundscapePlayer(false)}
        currentType={focusSoundscapeType}
        onChangeType={(newType) => setFocusSoundscapeType(newType)}
      />

      <PersonalitySidebar
        isOpen={showPersonalitySidebar}
        onClose={() => setShowPersonalitySidebar(false)}
        currentPersonality={personalityMode}
        onSelectPersonality={switchPersonalityMode}
      />

      <VisualStudyBoard
        isOpen={showStudyBoard}
        onClose={() => setShowStudyBoard(false)}
        onSwitchToSenseiPersonality={() => switchPersonalityMode("sensei")}
      />

      <LocalSystemBridgeModal
        isOpen={showLocalBridgeModal}
        onClose={() => setShowLocalBridgeModal(false)}
        onExecuteCommandPrompt={(cmd) => handleTextCommand(cmd)}
        selectedVoice={voiceName}
        onVoiceChange={handleVoiceChange}
        voicePitch={voicePitch}
        onPitchChange={handlePitchChange}
      />

      <CustomVideoManagerModal
        isOpen={showCustomVideoManager}
        onClose={() => setShowCustomVideoManager(false)}
      />

      <NexaMemoryCenterModal
        isOpen={showMemoryCenter}
        onClose={() => {
          setShowMemoryCenter(false);
          setMemoryCenterPrefill(null);
        }}
        prefillMemory={memoryCenterPrefill || undefined}
      />
    </div>
  );
}

import { Session, User } from "@supabase/supabase-js";
import {
  ArrowLeft,
  AtSign,
  BarChart3,
  Bell,
  BookOpen,
  Camera,
  Check,
  Cloud,
  Download,
  Heart,
  Home,
  Image,
  Info,
  Minus,
  Link as LinkIcon,
  LogOut,
  MessageCircle,
  Mic,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  PenLine,
  Plus,
  Search,
  Send,
  Share2,
  Sparkles,
  Star,
  Trash2,
  UserRound,
  ChevronDown,
  X as CloseIcon,
} from "lucide-react";
import { AnimatePresence, motion, useIsPresent } from "framer-motion";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { DiaryExportPreview } from "./components/DiaryExportPreview";
import { useCircleMessageBroadcast } from "./hooks/useCircleMessageBroadcast";
import { useCircleTyping } from "./hooks/useCircleTyping";
import { useJournalArchive } from "./hooks/useJournalArchive";
import { useJournalRange } from "./hooks/useJournalRange";
import { useSpeechRecognition } from "./hooks/useSpeechRecognition";
import { circleMessageFields, circleMessageLimit, mergeCircleMessages, messageFromDb } from "./lib/circleMessages";
import type { ChatMessage, DbCircleMessage } from "./lib/circleMessages";
import { dateMonthsAgo, dateYearsAgo, greeting, isoToday, longDate, themeForTime } from "./lib/date";
import { groupLegacyInbox, splitInbox } from "./lib/inbox";
import type { AppNotification, DbNotification, DbNotificationMatch, InboxFilter } from "./lib/inbox";
import { buildRangeAnalytics, entryFilterStartDate, isEntryInFilter } from "./lib/journalAnalytics";
import type { EntryFilter, RangeAnalytics, RangeEntry } from "./lib/journalAnalytics";
import { hasSupabaseConfig, supabase } from "./lib/supabase";
import type { AppIssue, EntryInsight, InsightCard, JournalEntry, SaveState, UserProfile } from "./types";

const emptyInsight: EntryInsight = {
  summary: "",
  reflection: "",
  mood: "",
  themes: [],
  isDreamLike: false,
  imagePrompt: "",
  cards: [],
};

const dreamChatEmojis = ["🌙", "✨", "🌀", "👁️", "💫", "🤯", "🌌", "🕯️", "🌊", "🔮", "💭", "😮", "🫧", "⭐", "🌸", "😶"];

const draftKeyFor = (entryId: string) => `lumora-draft-${entryId}`;

type LegalDocKey = "terms" | "privacy" | "cookies" | "ai" | "contact";

type LegalDocument = {
  title: string;
  updated: string;
  intro: string;
  sections: Array<{
    heading: string;
    body: string[];
  }>;
};

type ShareableDream = {
  id: string;
  date: string;
  excerpt: string;
  content: string;
  matchScore: number;
};

type ActiveDreamMatch = {
  id: string;
  score: number;
  currentUserAnonymous: boolean;
  otherUserAnonymous: boolean;
  canReadTheirDream: boolean;
  otherProfile: {
    id: string;
    displayName: string;
    avatarUrl: string;
  };
  yourDream: ShareableDream;
  theirDream: ShareableDream;
};

type CommandView = "archive" | "insights" | "analytics";
type ArchiveFilter = "all" | EntryFilter;

type SocialStage = "none" | "consent" | "share" | "chat";

type ArchiveDetail = "reflection" | "image";

type LoadCircleMessagesOptions = {
  quiet?: boolean;
};

const legalDocuments: Record<LegalDocKey, LegalDocument> = {
  terms: {
    title: "Terms and Conditions",
    updated: "June 16, 2026",
    intro: "These Terms govern your access to MangDiary, a private journaling and dream-reflection app.",
    sections: [
      {
        heading: "Using MangDiary",
        body: [
          "You may use MangDiary to write journal entries and dreams, generate reflections, create memory images, upload a profile picture, receive dream-match notifications, and message users after both people choose to share.",
          "You are responsible for the entries, profile details, messages, and other content you add to your account.",
        ],
      },
      {
        heading: "Accounts and security",
        body: [
          "You can sign in with Google or with an email or username after setting a password. Keep your password private and tell us if you believe your account has been accessed without permission.",
          "We may suspend or limit accounts that misuse the service, attempt to access another user's data, abuse messaging, or interfere with the app.",
        ],
      },
      {
        heading: "AI reflections and dream matches",
        body: [
          "AI reflections, interpretations, image prompts, and dream matches are informational and creative features. They are not medical, psychological, legal, or professional advice.",
          "Dream matching is based on automated similarity signals. A match does not mean two users know each other, shared a real event, or should disclose private information.",
        ],
      },
      {
        heading: "User content",
        body: [
          "Your journal entries remain yours. You give MangDiary the limited permission needed to store, process, display, back up, analyze, and transmit your content so the app can work.",
          "Do not upload illegal content, content that violates another person's privacy or rights, or messages that harass, threaten, exploit, or impersonate others.",
        ],
      },
      {
        heading: "Availability and changes",
        body: [
          "MangDiary may change, pause, or discontinue features. We try to keep the app reliable, but we do not guarantee uninterrupted availability or error-free operation.",
          "We may update these Terms when the app changes. Continued use after an update means you accept the updated Terms.",
        ],
      },
    ],
  },
  privacy: {
    title: "Privacy Policy",
    updated: "June 16, 2026",
    intro: "This Privacy Policy explains how MangDiary handles account data, private journal content, AI processing, dream matching, profile data, and device data.",
    sections: [
      {
        heading: "Information we collect",
        body: [
          "Account information: email address, authentication provider, username, display name, password status, and profile details you choose to add.",
          "Journal information: dreams, daily entries, summaries, reflections, mood labels, themes, generated image prompts, memory images, and saved dates.",
          "Social information: dream-match records, match notifications, consent choices, shared dream references, anonymous sharing choices, and Dream Circle messages.",
          "Technical information: device/browser data needed for login, security, session persistence, app performance, and troubleshooting.",
        ],
      },
      {
        heading: "How we use information",
        body: [
          "We use your information to operate the journal, save entries, authenticate your account, generate reflections and images, find dream matches, send notifications, show your profile, and support messaging after mutual consent.",
          "We do not sell your journal entries or profile information. We do not use private dreams to advertise third-party products.",
        ],
      },
      {
        heading: "AI and service providers",
        body: [
          "MangDiary uses Supabase for authentication, database, storage, and server-side access controls.",
          "When you request reflections, image generation, or dream matching, relevant text or derived data may be sent to AI providers such as Gemini. OpenAI may remain configured as a fallback for embeddings if enabled by the operator.",
          "AI providers process the content needed to return the requested feature. Avoid entering content you do not want processed by these services.",
        ],
      },
      {
        heading: "Dream matching privacy",
        body: [
          "Dream matching runs server-side. Users do not see another user's raw dream text just because a match exists.",
          "A match notification invites both users to accept. Sharing and conversation happen only after the app's consent flow.",
        ],
      },
      {
        heading: "Your choices",
        body: [
          "You can edit or delete entries in the journal, update your profile, upload or replace your profile picture, turn off dream matching in profile settings, and sign out at any time.",
          "You can request access, correction, deletion, or other privacy help through the contact method listed in this app.",
        ],
      },
      {
        heading: "Children",
        body: [
          "MangDiary is not intended for children under 13. Do not use the app if you are under 13.",
          "If we learn that a child under 13 provided personal information, we will take steps to delete it where required.",
        ],
      },
    ],
  },
  cookies: {
    title: "Cookie and Local Storage Policy",
    updated: "June 16, 2026",
    intro: "MangDiary uses cookies and browser storage to keep the app signed in, save drafts, remember interface state, and support security.",
    sections: [
      {
        heading: "What we use",
        body: [
          "Authentication storage keeps you signed in through Supabase and supports session refresh.",
          "Local storage may temporarily keep unsaved drafts, preview content, the welcome-screen state, and a daily reflection run marker.",
          "Browser speech recognition is handled by the browser. MangDiary receives transcript text only when you use the microphone feature.",
        ],
      },
      {
        heading: "Analytics and advertising",
        body: [
          "MangDiary does not currently use advertising cookies or sell cookie-based behavioral profiles.",
          "If analytics or marketing tools are added later, this policy should be updated before those tools are enabled.",
        ],
      },
      {
        heading: "Managing storage",
        body: [
          "You can clear cookies and site data through your browser settings. Clearing storage may sign you out and remove local unsaved drafts.",
          "Some storage is necessary for login and app security, so the app may not work correctly if all cookies or local storage are blocked.",
        ],
      },
    ],
  },
  ai: {
    title: "AI and Wellness Notice",
    updated: "June 16, 2026",
    intro: "MangDiary uses AI to help reflect on dreams and journal entries. These features are supportive, not diagnostic.",
    sections: [
      {
        heading: "Not professional advice",
        body: [
          "AI reflections, symbols, themes, memory images, analytics, and dream matches are not medical care, mental health treatment, crisis support, legal advice, or financial advice.",
          "If you feel unsafe, distressed, or at risk of harming yourself or someone else, contact local emergency services or a qualified crisis support provider immediately.",
        ],
      },
      {
        heading: "How to read interpretations",
        body: [
          "Dream interpretations are creative readings based on the text you provide and may be incomplete, inaccurate, or emotionally wrong for you.",
          "Use reflections as prompts for your own thinking. You do not need to accept an interpretation that does not feel useful.",
        ],
      },
      {
        heading: "Dream matching caution",
        body: [
          "Dream matches are similarity suggestions, not proof of shared experience or personal compatibility.",
          "Share only what you are comfortable sharing and avoid revealing sensitive personal information to another user until you trust the conversation.",
        ],
      },
    ],
  },
  contact: {
    title: "Contact and Legal Requests",
    updated: "June 16, 2026",
    intro: "Use this notice for privacy, account, safety, and legal requests related to MangDiary.",
    sections: [
      {
        heading: "Privacy and account requests",
        body: [
          "For access, deletion, correction, account, or privacy questions, contact the MangDiary operator using the official support email or contact channel published for the service.",
          "Include the email or username on your account and the type of request you are making. Do not include your password.",
        ],
      },
      {
        heading: "Safety reports",
        body: [
          "If another user misuses Dream Circle messaging or pressures you to share private details, stop the conversation and report the issue through the available support channel.",
          "If there is immediate danger, contact local emergency services first.",
        ],
      },
      {
        heading: "Legal review",
        body: [
          "These documents are a product-specific starting point. If MangDiary is operated commercially or made available in multiple regions, have qualified legal counsel review them before relying on them as final legal terms.",
        ],
      },
    ],
  },
};

export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [booting, setBooting] = useState(true);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setBooting(false);
    });

    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setBooting(false);
    });

    return () => data.subscription.unsubscribe();
  }, []);

  if (booting) return <Splash />;
  if (!hasSupabaseConfig) return import.meta.env.DEV ? <LocalPreviewApp /> : <MissingConfig />;
  if (!session) return <AuthScreen />;
  return <JournalApp key={session.user.id} user={session.user} />;
}

function Splash() {
  return (
    <main className="app-shell theme-morning">
      <div className="centered">
        <BookOpen size={30} />
      </div>
    </main>
  );
}

function MissingConfig() {
  return (
    <main className="app-shell theme-morning">
      <section className="auth-panel">
        <BookOpen />
        <h1>MangDiary</h1>
        <p>Add your Supabase environment values in `.env.local` to open the journal.</p>
      </section>
      <LegalFooter />
    </main>
  );
}

function LocalPreviewApp() {
  const today = isoToday();
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const [autoTheme, setAutoTheme] = useState(themeForTime());
  const theme = autoTheme;
  const [content, setContent] = useState(() => localStorage.getItem(`lumora-preview-${today}`) || "");
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [insight, setInsight] = useState<EntryInsight>(emptyInsight);
  const [timelineOpen, setTimelineOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [entryFilter, setEntryFilter] = useState<EntryFilter>("daily");

  useEffect(() => {
    document.body.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    const timer = window.setInterval(() => setAutoTheme(themeForTime()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const focusTimer = window.setTimeout(() => editorRef.current?.focus(), 150);
    return () => window.clearTimeout(focusTimer);
  }, []);

  useEffect(() => {
    setSaveState("saving");
    const timer = window.setTimeout(() => {
      localStorage.setItem(`lumora-preview-${today}`, content);
      setSaveState("saved");
    }, 800);
    return () => window.clearTimeout(timer);
  }, [content, today]);

  useEffect(() => {
    if (content.trim().length < 120) {
      setInsight(emptyInsight);
      return;
    }
    const local = localPreviewInsight(content);
    setInsight(local);
  }, [content]);

  const speech = useSpeechRecognition((text) => {
    setContent((current) => `${current}${current.endsWith(" ") || current.length === 0 ? "" : " "}${text}`);
  });

  const previewEntries = useMemo(
    () => [
      {
        date: today,
        title: "Today",
        summary: content.trim() || "Today's page is ready.",
      },
    ],
    [content, today],
  );

  const filteredPreviewEntries = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return previewEntries.filter((item) => {
      const matchesSearch = !needle || `${item.title} ${item.summary}`.toLowerCase().includes(needle);
      return matchesSearch && isEntryInFilter(item.date, entryFilter);
    });
  }, [entryFilter, previewEntries, query]);

  function runPreviewInsight() {
    setInsight(localPreviewInsight(content));
    document.querySelector(".reflection")?.scrollIntoView({ behavior: "smooth", block: "start" });
    setTimelineOpen(false);
  }

  return (
    <main className={`app-shell theme-${theme}`}>
      <div className="paper-grain" />
      <header className="top-bar preview-top-bar">
        <button className="icon-button menu-button" type="button" onClick={() => setTimelineOpen((open) => !open)} aria-label="Menu">
          {timelineOpen ? <PanelLeftClose /> : <PanelLeftOpen />}
          <span>Menu</span>
        </button>
        <span className="config-note">Add `.env.local` for Supabase</span>
      </header>
      <div className="journal-layout preview-layout">
        <AnimatePresence>
          {timelineOpen ? (
            <motion.aside
              className="timeline"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            >
              <div className="timeline-head">
                <h2 className="timeline-title">Menu</h2>
                <span>{theme}</span>
              </div>
              <div className="menu-actions">
                <button type="button" onClick={() => setTimelineOpen(false)}>Today</button>
                <button type="button" onClick={runPreviewInsight}>AI Insights</button>
              </div>
              <EntryFilterTabs value={entryFilter} onChange={setEntryFilter} />
              <div className="search-box">
                <Search size={16} />
                <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search memories" />
              </div>
              <div className="timeline-list">
                {filteredPreviewEntries.map((item) => (
                  <button className="timeline-item active" key={item.date} type="button" onClick={() => setTimelineOpen(false)}>
                    <Cloud className="timeline-cloud" size={18} />
                    <span>{item.title}</span>
                    <small>{item.summary}</small>
                  </button>
                ))}
              </div>
              <p className="timeline-empty">Older entries appear here after Supabase is connected.</p>
            </motion.aside>
          ) : null}
        </AnimatePresence>
        <section className="journal-page preview-page">
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="entry-heading">
            <h1>{greeting()}</h1>
            <time>{longDate(today)}</time>
          </motion.div>
          <textarea
            ref={editorRef}
            value={content}
            onChange={(event) => setContent(event.target.value)}
            placeholder="How are you feeling today?"
            className="journal-editor"
            aria-label="Journal entry"
          />
          <footer className="entry-actions">
            <div className="voice-control">
              <button
                className={speech.isListening ? "voice-button listening" : "voice-button"}
                type="button"
                onClick={speech.isListening ? speech.stop : speech.start}
                disabled={!speech.supported}
                aria-label={speech.isListening ? "Stop dictation" : "Start dictation"}
              >
                <Mic />
              </button>
              <div className={speech.transcript ? "live-transcript active" : "live-transcript"} aria-live="polite">
                {speech.transcript || " "}
              </div>
            </div>
            <SaveStatus state={saveState} />
          </footer>
          <ReflectionPanel insight={insight} state="idle" error="" onReflect={() => setInsight(localPreviewInsight(content))} />
        </section>
      </div>
      <LegalFooter />
    </main>
  );
}

function AuthScreen() {
  const [error, setError] = useState("");
  const [pending, setPending] = useState<"google" | "password" | null>(null);
  const [loginIdentifier, setLoginIdentifier] = useState("");
  const [password, setPassword] = useState("");

  async function signInWithGoogle() {
    if (pending) return;
    setPending("google");
    setError("");
    try {
      const { error: authError } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: window.location.origin },
      });
      if (authError) throw authError;
    } catch (authError) {
      setPending(null);
      setError(authError instanceof Error ? authError.message : "Could not open Google sign-in. Try again.");
    }
  }

  async function signInWithPassword() {
    if (pending) return;
    const identifier = loginIdentifier.trim();
    if (!identifier || !password) {
      setError("Enter your email or username and password.");
      return;
    }

    setPending("password");
    setError("");

    try {
      const response = await fetch("/api/password-login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier, password }),
      });
      const result = await readJsonResponse<{ session?: { access_token?: string; refresh_token?: string }; error?: string }>(response);
      if (!response.ok || result.error || !result.session?.access_token || !result.session.refresh_token) {
        throw new Error(result.error || "Invalid login credentials.");
      }

      const { error: sessionError } = await supabase.auth.setSession({
        access_token: result.session.access_token,
        refresh_token: result.session.refresh_token,
      });
      if (sessionError) throw sessionError;
    } catch (authError) {
      setPending(null);
      setError(authError instanceof Error ? authError.message : "Invalid login credentials.");
    }
  }

  return (
    <main className="app-shell theme-morning sign-in-shell">
      <section className="auth-panel sign-in-panel" aria-labelledby="sign-in-title">
        <header className="sign-in-heading">
          <div>
            <BookOpen className="brand-mark" aria-hidden="true" />
            <h1 id="sign-in-title">MangDiary</h1>
          </div>
          <p>Sign in to your diary.</p>
        </header>
        <form className="sign-in-form" onSubmit={(event) => {
          event.preventDefault();
          void signInWithPassword();
        }}>
          <label className="sign-in-field">
            Email or username
            <input
              value={loginIdentifier}
              onChange={(event) => setLoginIdentifier(event.target.value)}
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              required
              readOnly={pending !== null}
            />
          </label>
          <label className="sign-in-field">
            Password
            <input
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              type="password"
              autoComplete="current-password"
              required
              readOnly={pending !== null}
            />
          </label>
          <button className="sign-in-submit" type="submit" disabled={pending !== null}>
            {pending === "password" ? "Signing in..." : "Sign in"}
          </button>
        </form>
        <span className="sign-in-divider" aria-hidden="true">or</span>
        <button className="google-button" type="button" onClick={signInWithGoogle} disabled={pending !== null}>
          <span className="google-g" aria-hidden="true">G</span>
          {pending === "google" ? "Opening Google..." : "Continue with Google"}
        </button>
        {error ? <p className="form-error" role="alert">{error}</p> : null}
      </section>
      <LegalFooter />
    </main>
  );
}

function JournalApp({ user }: { user: User }) {
  const today = isoToday();
  const newDraftKey = `lumora-draft-new-${user.id}`;
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const archiveHeadingRef = useRef<HTMLHeadingElement>(null);
  const archiveRowRef = useRef<HTMLButtonElement | null>(null);
  const saveRequestRef = useRef<Promise<boolean> | null>(null);
  const switchingEditorRef = useRef(false);
  const dailyReflectionRef = useRef("");
  const deletingEntryRef = useRef<string | null>(null);
  const lastAnalyzedRef = useRef("");
  const accessTokenRef = useRef("");
  const dreamMatchAttemptRef = useRef(0);
  const chatAttemptRef = useRef(0);
  const circleIdRef = useRef<string | null>(null);
  const sendingChatRef = useRef(false);
  const notificationsPollingRef = useRef(false);
  const inboxLoadRef = useRef(0);
  const inboxRpcMissingRef = useRef(false);
  const inboxReadRequestsRef = useRef(new Set<string>());
  const activityOpenRef = useRef(0);
  const dreamMatchRunInFlightRef = useRef<Set<string>>(new Set());
  const [autoTheme, setAutoTheme] = useState(themeForTime());
  const theme = autoTheme;
  const [entry, setEntry] = useState<JournalEntry | null>(null);
  const [content, setContent] = useState(() => localStorage.getItem(newDraftKey) ?? "");
  const editorContentRef = useRef(content);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [entries, setEntries] = useState<JournalEntry[]>([]);
  const [query, setQuery] = useState("");
  const [entryFilter, setEntryFilter] = useState<EntryFilter>("daily");
  const [archiveFilter, setArchiveFilter] = useState<ArchiveFilter>("all");
  const [commandView, setCommandView] = useState<CommandView>("archive");
  const [timelineOpen, setTimelineOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<JournalEntry | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState("");
  const deletingActiveEntry = Boolean(entry && entry.id === deletingId);
  const [selectedDate, setSelectedDate] = useState(today);
  const [selectedEntryId, setSelectedEntryId] = useState<string | null>(null);
  const [insight, setInsight] = useState<EntryInsight>(emptyInsight);
  const [memory, setMemory] = useState<JournalEntry | null>(null);
  const [weekly, setWeekly] = useState("");
  const [monthly, setMonthly] = useState("");
  const [imageState, setImageState] = useState<"idle" | "generating" | "warning" | "error">("idle");
  const [imageError, setImageError] = useState("");
  const [insightState, setInsightState] = useState<"idle" | "reflecting" | "error">("idle");
  const [insightError, setInsightError] = useState("");
  const [rangeInsight, setRangeInsight] = useState<EntryInsight>(emptyInsight);
  const [rangeInsightFilter, setRangeInsightFilter] = useState<EntryFilter | null>(null);
  const [rangeInsightState, setRangeInsightState] = useState<"idle" | "reflecting" | "error">("idle");
  const [rangeInsightError, setRangeInsightError] = useState("");
  const rangeInsightRequest = useRef(0);
  const [issue, setIssue] = useState<AppIssue | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileForm, setProfileForm] = useState<ProfileForm>(() => profileFormFromUser(user));
  const [profileState, setProfileState] = useState<"idle" | "loading" | "saving" | "error">("loading");
  const [profileSaveSection, setProfileSaveSection] = useState<ProfileSaveSection | null>(null);
  const [profileError, setProfileError] = useState("");
  const [avatarState, setAvatarState] = useState<"idle" | "uploading" | "error">("idle");
  const [avatarError, setAvatarError] = useState("");
  const [passwordForm, setPasswordForm] = useState<PasswordForm>({ password: "", confirmPassword: "" });
  const [passwordState, setPasswordState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [passwordError, setPasswordError] = useState("");
  const [matchesOpen, setMatchesOpen] = useState(false);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [inboxError, setInboxError] = useState("");
  const [inboxLoaded, setInboxLoaded] = useState(false);
  const [activityLoadingId, setActivityLoadingId] = useState<string | null>(null);
  const [activityError, setActivityError] = useState("");
  const [socialStage, setSocialStage] = useState<SocialStage>("none");
  const [shareAnonymously, setShareAnonymously] = useState(true);
  const [activeDreamMatch, setActiveDreamMatch] = useState<ActiveDreamMatch | null>(null);
  const [dreamMatchState, setDreamMatchState] = useState<"idle" | "loading" | "ready" | "empty" | "error">("idle");
  const [dreamMatchError, setDreamMatchError] = useState("");
  const [activeCircleId, setActiveCircleId] = useState<string | null>(null);
  const [circleState, setCircleState] = useState<"idle" | "opening" | "ready" | "error">("idle");
  const [circleError, setCircleError] = useState("");
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatDraft, setChatDraft] = useState("");
  const [chatMinimized, setChatMinimized] = useState(false);
  const [chatSending, setChatSending] = useState(false);
  const [archiveEntry, setArchiveEntry] = useState<JournalEntry | null>(null);
  const [archiveDetail, setArchiveDetail] = useState<ArchiveDetail | null>(null);

  const archive = useJournalArchive({
    userId: user.id,
    enabled: timelineOpen && commandView === "archive",
    search: query.trim(),
    startDate: archiveFilter === "all" ? null : entryFilterStartDate(archiveFilter, today),
    today,
  });
  const rangeStart = entryFilterStartDate(entryFilter, today);
  const range = useJournalRange(user.id, rangeStart, today, timelineOpen && commandView !== "archive", entries);

  useEffect(() => {
    const timer = window.setInterval(() => setAutoTheme(themeForTime()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    document.body.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const { data, error } = await supabase.from("profiles").select("*").eq("id", user.id).maybeSingle();
        if (!active) return;
        if (error) throw error;

        const nextProfile = (data as UserProfile | null) || null;
        setProfile(nextProfile);
        setProfileForm(profileFormFromUser(user, nextProfile));
        setProfileState("idle");
      } catch (error) {
        if (!active) return;
        setProfileState("error");
        setProfileError(profileIssue(profileErrorMessage(error)));
      }
    })();
    return () => { active = false; };
    // Auth metadata refreshes must not reset edits to this account's settings.
  }, [user.id]);

  const loadNotifications = useCallback(async () => {
    const requestId = ++inboxLoadRef.current;
    const apply = (rows: DbNotification[]) => {
      if (requestId !== inboxLoadRef.current) return;
      setNotifications(rows.map(notificationFromDb).map((item) => inboxReadRequestsRef.current.has(item.id) ? { ...item, unreadCount: 0 } : item));
      setInboxError("");
      setInboxLoaded(true);
    };

    try {
      if (!inboxRpcMissingRef.current) {
        const { data, error } = await supabase.rpc("get_mangdiary_inbox");
        if (!error) {
          if (!Array.isArray(data)) throw new Error("Unexpected inbox response.");
          apply(data as DbNotification[]);
          return;
        }
        if (error.code !== "PGRST202") throw error;
        inboxRpcMissingRef.current = true;
      }

      const query = () => supabase.from("notifications")
        .select("id, type, title, body, is_read, related_match_id, related_entry_id, created_at")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false });
      const results = await Promise.all([
        query().eq("type", "dream_match").limit(50).returns<DbNotification[]>(),
        query().eq("type", "message").limit(100).returns<DbNotification[]>(),
        query().not("type", "in", "(dream_match,message)").limit(30).returns<DbNotification[]>(),
      ]);
      if (results.some((result) => result.error)) throw new Error("Could not read the inbox.");

      const rows = results.flatMap((result) => result.data ?? [])
        .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || b.id.localeCompare(a.id));
      const matchIds = [...new Set(rows.flatMap((item) => item.related_match_id ? [item.related_match_id] : []))];
      const { data: matches } = matchIds.length
        ? await supabase.from("dream_matches").select("id, user_a_id, entry_a_id, entry_b_id, consent_a, consent_b, share_a_entry_id, share_b_entry_id")
          .in("id", matchIds).returns<DbNotificationMatch[]>()
        : { data: [] };
      apply(groupLegacyInbox(rows, matches ?? [], user.id));
    } catch {
      if (requestId === inboxLoadRef.current) {
        setInboxError("Could not load the inbox.");
        setInboxLoaded(true);
      }
    }
  }, [user.id]);

  useEffect(() => {
    void loadNotifications();
  }, [loadNotifications]);

  useEffect(() => {
    let stopped = false;
    const pollNotifications = async () => {
      if (stopped || notificationsPollingRef.current) return;
      notificationsPollingRef.current = true;
      try {
        await loadNotifications();
      } finally {
        notificationsPollingRef.current = false;
      }
    };

    const timer = window.setInterval(() => {
      void pollNotifications();
    }, 5000);

    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [loadNotifications]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      accessTokenRef.current = data.session?.access_token || "";
    });

    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      accessTokenRef.current = nextSession?.access_token || "";
    });

    return () => data.subscription.unsubscribe();
  }, []);

  const loadEntries = useCallback(async () => {
    const { data, error } = await supabase
      .from("journal_entries")
      .select("*")
      .eq("user_id", user.id)
      .order("entry_date", { ascending: false })
      .order("created_at", { ascending: false })
      .order("entry_index", { ascending: false })
      .limit(50);
    if (error) {
      setIssue(databaseIssue(error.message));
      setEntries([]);
      return;
    }
    setEntries((data as JournalEntry[]) || []);
  }, [user.id]);

  const nextEntryIndex = useCallback(async (entryDate: string) => {
    const { data, error } = await supabase
      .from("journal_entries")
      .select("entry_index")
      .eq("user_id", user.id)
      .eq("entry_date", entryDate)
      .order("entry_index", { ascending: false })
      .limit(1);
    if (error) throw new Error(error.message);

    const latest = data?.[0] as Pick<JournalEntry, "entry_index"> | undefined;
    return (latest?.entry_index || 0) + 1;
  }, [user.id]);

  const updateEditorContent = useCallback((value: string) => {
    editorContentRef.current = value;
    setContent(value);
  }, []);

  const applyEntry = useCallback((nextEntry: JournalEntry, currentDraft = localStorage.getItem(draftKeyFor(nextEntry.id))) => {
    setEntry(nextEntry);
    setSelectedEntryId(nextEntry.id);
    setSelectedDate(nextEntry.entry_date);
    updateEditorContent(currentDraft ?? nextEntry.content ?? "");
    setInsight({
      summary: nextEntry.summary || "",
      reflection: nextEntry.reflection || "",
      mood: nextEntry.mood || "",
      themes: nextEntry.themes || [],
      isDreamLike: false,
      imagePrompt: nextEntry.image_prompt || "",
      cards: buildStoredInsightCards(nextEntry),
    });
    setIssue(null);
  }, [updateEditorContent]);

  const loadEntryForDate = useCallback(
    async (entryDate: string, canReplaceEditor: () => boolean = () => true) => {
      const { data, error } = await supabase
        .from("journal_entries")
        .select("*")
        .eq("user_id", user.id)
        .eq("entry_date", entryDate)
        .order("entry_index", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error) {
        setIssue(databaseIssue(error.message));
        return;
      }
      if (data) {
        if (canReplaceEditor()) applyEntry(data as JournalEntry);
        return;
      }

      if (!canReplaceEditor()) return;
      try {
        const entryIndex = await nextEntryIndex(entryDate);
        if (!canReplaceEditor()) return;
        const { data: created, error: createError } = await supabase
          .from("journal_entries")
          .insert({ user_id: user.id, entry_date: entryDate, entry_index: entryIndex, content: "" })
          .select("*")
          .single();
        if (createError) throw new Error(createError.message);
        if (created && canReplaceEditor()) applyEntry(created as JournalEntry);
        await loadEntries();
      } catch (error) {
        setIssue(databaseIssue(error instanceof Error ? error.message : "Could not open today's entry."));
      }
    },
    [applyEntry, loadEntries, nextEntryIndex, user.id],
  );

  useEffect(() => {
    loadEntries();
  }, [loadEntries]);

  useEffect(() => {
    if (selectedDate === today) {
      const timer = window.setTimeout(() => editorRef.current?.focus(), 150);
      return () => window.clearTimeout(timer);
    }
  }, [selectedDate, today]);

  useEffect(() => {
    const targetDates = [dateYearsAgo(1), dateMonthsAgo(6)];
    const found = entries.find((item) => targetDates.includes(item.entry_date) && item.content.trim().length > 0);
    setMemory(found || null);
  }, [entries]);

  const persist = useCallback((): Promise<boolean> => {
    if (entry && deletingEntryRef.current === entry.id) return Promise.resolve(false);
    if (saveRequestRef.current) return saveRequestRef.current;
    const nextContent = editorContentRef.current;
    if (entry ? nextContent === entry.content : !nextContent.trim()) return Promise.resolve(true);

    setSaveState("saving");
    const request = (async () => {
      try {
        const table = supabase.from("journal_entries");
        const write = entry
          ? table.update({ content: nextContent, updated_at: new Date().toISOString() }).eq("id", entry.id).eq("user_id", user.id)
          : table.insert({ user_id: user.id, entry_date: today, entry_index: await nextEntryIndex(today), content: nextContent });
        const { data, error } = await write.select("*").single();
        if (error || !data) throw new Error(error?.message || "No saved entry was returned. Try saving again.");

        const savedEntry = data as JournalEntry;
        const latestContent = editorContentRef.current;
        const hasNewEdits = latestContent !== nextContent;
        const key = draftKeyFor(savedEntry.id);
        if (hasNewEdits) localStorage.setItem(key, latestContent);
        else localStorage.removeItem(key);

        if (entry) {
          setEntry(savedEntry);
        } else {
          applyEntry(savedEntry, latestContent);
          localStorage.removeItem(newDraftKey);
        }

        setSaveState(hasNewEdits ? "saving" : "saved");
        setIssue(null);
        void loadEntries();
        if (!entry || wordCount(entry.content) < 8) void runDreamMatchForEntry(savedEntry.id, nextContent);
        return !hasNewEdits;
      } catch (error) {
        setSaveState("error");
        setIssue(databaseIssue(error instanceof Error ? error.message : "Try saving your draft again."));
        return false;
      }
    })();

    saveRequestRef.current = request.finally(() => { saveRequestRef.current = null; });
    return saveRequestRef.current;
  }, [applyEntry, entry, loadEntries, newDraftKey, nextEntryIndex, today, user.id]);

  useEffect(() => {
    if (deletingActiveEntry) return;
    const key = entry ? draftKeyFor(entry.id) : newDraftKey;
    const hasEdits = entry ? content !== entry.content : Boolean(content.trim());
    if (!hasEdits && !saveRequestRef.current) {
      localStorage.removeItem(key);
      setSaveState(entry ? "saved" : "idle");
      return;
    }

    localStorage.setItem(key, content);
    setSaveState("saving");
    const timer = window.setTimeout(() => void persist(), 1200);
    return () => window.clearTimeout(timer);
  }, [content, deletingActiveEntry, entry, newDraftKey, persist]);

  useEffect(() => {
    const flush = () => {
      const latestContent = editorContentRef.current;
      if (!entry) {
        if (latestContent.trim()) localStorage.setItem(newDraftKey, latestContent);
      } else if (latestContent !== entry.content) {
        if (deletingEntryRef.current === entry.id) return;
        localStorage.setItem(draftKeyFor(entry.id), latestContent);
        if (saveRequestRef.current) return;
        navigator.sendBeacon?.(
          "/api/beacon-save",
          JSON.stringify({ id: entry.id, userId: user.id, content: latestContent, accessToken: accessTokenRef.current }),
        );
      }
    };
    window.addEventListener("beforeunload", flush);
    return () => window.removeEventListener("beforeunload", flush);
  }, [entry, newDraftKey, user.id]);

  useEffect(() => {
    if (entries.length === 0) return;
    const runKey = `mangdiary-daily-reflection-${user.id}-${today}`;
    if (dailyReflectionRef.current === runKey || localStorage.getItem(runKey) === "done") return;

    const previousEntry = entries.find(
      (item) => item.entry_date < today && item.content.trim().split(/\s+/).filter(Boolean).length >= 8 && !item.reflection,
    );

    if (!previousEntry) {
      dailyReflectionRef.current = runKey;
      localStorage.setItem(runKey, "done");
      return;
    }

    dailyReflectionRef.current = runKey;
    localStorage.setItem(runKey, "done");

    void (async () => {
      const selected = previousEntry.id === selectedEntryId;
      if (selected) {
        setInsightState("reflecting");
        setInsightError("");
      }

      try {
        const nextInsight = await analyzeEntry(previousEntry.content);
        if (!nextInsight) throw new Error("Reflection could not be generated.");
        const { data, error } = await supabase
          .from("journal_entries")
          .update({
            summary: nextInsight.summary,
            reflection: nextInsight.reflection,
            mood: nextInsight.mood,
            themes: nextInsight.themes,
            image_prompt: nextInsight.imagePrompt,
          })
          .eq("id", previousEntry.id)
          .eq("user_id", user.id)
          .select("*")
          .single();
        if (error) throw error;
        if (selected && data) {
          setEntry(data as JournalEntry);
          setInsight(nextInsight);
          setInsightState("idle");
          setIssue(null);
        }
        await loadEntries();
      } catch (error) {
        if (selected) {
          setInsightState("error");
          setInsightError(error instanceof Error ? error.message : "Reflection could not be generated.");
        }
      }
    })();
  }, [entries, loadEntries, selectedEntryId, today, user.id]);

  useEffect(() => {
    if (entries.length === 0) return;
    setWeekly(buildPeriodReflection(entries.slice(0, 7), "week"));
    setMonthly(buildPeriodReflection(entries.slice(0, 31), "month"));
  }, [entries]);

  const insertSpeech = useCallback((text: string) => {
    const current = editorContentRef.current;
    updateEditorContent(`${current}${current.endsWith(" ") || current.length === 0 ? "" : " "}${text}`);
  }, [updateEditorContent]);

  const speech = useSpeechRecognition(insertSpeech);

  const archiveGroups = useMemo(() => {
    const groups = new Map<string, JournalEntry[]>();
    for (const item of archive.rows) {
      const day = groups.get(item.entry_date);
      if (day) day.push(item);
      else groups.set(item.entry_date, [item]);
    }
    return Array.from(groups);
  }, [archive.rows]);

  const rangeAnalytics = useMemo(() => buildRangeAnalytics(range.rows, rangeStart, today), [range.rows, rangeStart, today]);

  const selectedShareDream = activeDreamMatch?.yourDream;
  const matchedOtherDream = activeDreamMatch?.theirDream;
  const unreadInboxCount = notifications.filter((item) => item.unreadCount > 0).length;
  const canGenerateMemoryImage = content.trim().length >= 40;

  async function refreshInsight(manual: boolean) {
    if (!entry || content.trim().length < 40) {
      if (manual) {
        setInsightState("error");
        setInsightError("Write a little more before generating a reflection.");
      }
      return;
    }

    setInsightState("reflecting");
    setInsightError("");

    try {
      const nextInsight = await analyzeEntry(content);
      if (!nextInsight) throw new Error("Reflection could not be generated.");
      lastAnalyzedRef.current = content;
      setInsight(nextInsight);
      const { data, error } = await supabase
        .from("journal_entries")
        .update({
          summary: nextInsight.summary,
          reflection: nextInsight.reflection,
          mood: nextInsight.mood,
          themes: nextInsight.themes,
          image_prompt: nextInsight.imagePrompt,
        })
        .eq("id", entry.id)
        .eq("user_id", user.id)
        .select("*")
        .single();
      if (error) throw error;
      if (data) {
        setEntry(data as JournalEntry);
        setIssue(null);
      }
      await loadEntries();
      setInsightState("idle");
    } catch (error) {
      setInsightState("error");
      setInsightError(error instanceof Error ? error.message : "Reflection could not be generated.");
    }
  }

  function scrollTo(selector: string) {
    document.querySelector(selector)?.scrollIntoView({ behavior: "smooth", block: "start" });
    setTimelineOpen(false);
  }

  function runAiInsights() {
    scrollTo(".reflection");
    void refreshInsight(true);
  }

  async function runRangeInsights() {
    if (range.status !== "ready") return;
    const request = ++rangeInsightRequest.current;
    const prompt = buildRangeInsightPrompt(range.rows, entryFilter);

    if (!prompt) {
      setRangeInsightState("error");
      setRangeInsightError(`No written dreams in the selected ${entryFilter} range yet.`);
      setRangeInsight(emptyInsight);
      setRangeInsightFilter(entryFilter);
      return;
    }

    setRangeInsightState("reflecting");
    setRangeInsightError("");
    setRangeInsightFilter(entryFilter);
    setRangeInsight(emptyInsight);

    try {
      const nextInsight = await analyzeEntry(prompt);
      if (request !== rangeInsightRequest.current) return;
      if (!nextInsight) throw new Error("Range reading could not be generated.");
      setRangeInsight(nextInsight);
      setRangeInsightState("idle");
    } catch (error) {
      if (request !== rangeInsightRequest.current) return;
      setRangeInsightState("error");
      setRangeInsightError(error instanceof Error ? error.message : "Range reading could not be generated.");
    }
  }

  async function markNotificationRead(item: AppNotification) {
    if (!item.unreadCount || inboxReadRequestsRef.current.has(item.id)) return;
    inboxReadRequestsRef.current.add(item.id);
    setNotifications((current) => current.map((row) => row.id === item.id ? { ...row, unreadCount: 0 } : row));

    try {
      const update = supabase.from("notifications").update({ is_read: true }).eq("user_id", user.id).eq("type", item.type);
      if (item.type === "message" && item.relatedMatchId) {
        update.eq("related_match_id", item.relatedMatchId).lte("created_at", item.createdAt);
      } else {
        update.in("id", item.unreadMatchIds.length ? item.unreadMatchIds : [item.id]);
      }
      const { error } = await update;
      if (error) throw error;
    } catch {
      setNotifications((current) => current.map((row) => row.id === item.id ? item : row));
    } finally {
      inboxReadRequestsRef.current.delete(item.id);
      await loadNotifications();
    }
  }

  async function runDreamMatchForEntry(entryId: string, savedContent: string) {
    if (wordCount(savedContent) < 8) return;
    if (dreamMatchRunInFlightRef.current.has(entryId)) return;
    dreamMatchRunInFlightRef.current.add(entryId);

    try {
      const { data } = await supabase.auth.getSession();
      const accessToken = data.session?.access_token || accessTokenRef.current;
      if (!accessToken) return;

      await fetch("/api/dream-match-run", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ entryId }),
      });
      await loadNotifications();
    } catch {
      return;
    } finally {
      dreamMatchRunInFlightRef.current.delete(entryId);
    }
  }

  async function loadDreamMatch(matchId: string | null): Promise<ActiveDreamMatch | null> {
    const attempt = ++dreamMatchAttemptRef.current;
    if (!matchId) {
      setDreamMatchState("empty");
      return null;
    }
    setDreamMatchState("loading");
    setDreamMatchError("");

    try {
      const { data } = await supabase.auth.getSession();
      const accessToken = data.session?.access_token || accessTokenRef.current;
      if (!accessToken) throw new Error("Sign in again to open this dream match.");

      const response = await fetch("/api/dream-match", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ matchId }),
      });
      const result = await readJsonResponse<{ match?: ActiveDreamMatch | null; error?: string }>(response);
      if (attempt !== dreamMatchAttemptRef.current) return null;
      if (!response.ok || result.error) throw new Error(result.error || "Dream match could not be opened.");

      if (!result.match) {
        setActiveDreamMatch(null);
        setDreamMatchState("empty");
        void loadNotifications();
        return null;
      }

      const match = result.match;
      setActiveDreamMatch(match);
      setShareAnonymously(match.currentUserAnonymous);
      setDreamMatchState("ready");
      void loadNotifications();
      return match;
    } catch (error) {
      if (attempt !== dreamMatchAttemptRef.current) return null;
      setDreamMatchState("error");
      setDreamMatchError(error instanceof Error ? error.message : "Dream match could not be opened.");
      void loadNotifications();
      return null;
    }
  }

  function openMatchesDrawer() {
    setActivityError("");
    setMatchesOpen(true);
    setTimelineOpen(false);
    closeProfile();
    void loadNotifications();
  }

  function closeMatchesDrawer() {
    activityOpenRef.current++;
    setActivityLoadingId(null);
    setActivityError("");
    setMatchesOpen(false);
  }

  async function openActivityEntry(item: AppNotification, opener: HTMLButtonElement) {
    if (!item.relatedEntryId) return;
    const attempt = ++activityOpenRef.current;
    setActivityLoadingId(item.id);
    setActivityError("");

    try {
      const { data, error } = await supabase.from("journal_entries").select("*")
        .eq("id", item.relatedEntryId).eq("user_id", user.id).maybeSingle<JournalEntry>();
      if (attempt !== activityOpenRef.current) return;
      if (error || !data) {
        setActivityError(error ? "Could not open this entry. Try again." : "This entry is no longer available.");
        return;
      }
      const detail = item.type === "reflection_ready" ? "reflection" : item.type === "memory_image" ? "image" : null;
      openDiaryReader(data, opener, detail);
      void markNotificationRead(item);
    } catch {
      if (attempt === activityOpenRef.current) setActivityError("Could not open this entry. Try again.");
    } finally {
      if (attempt === activityOpenRef.current) setActivityLoadingId(null);
    }
  }

  async function openDreamMatchFlow(notification: AppNotification) {
    const attempt = resetChatSession();
    closeMatchesDrawer();
    setSocialStage("consent");
    const match = notification?.relatedMatchId === activeDreamMatch?.id ? activeDreamMatch : await loadDreamMatch(notification?.relatedMatchId || null);
    if (attempt !== chatAttemptRef.current) return;
    if (!match) {
      setDreamMatchState("empty");
      return;
    }
    void markNotificationRead(notification);
  }

  async function openMessageNotification(notification: AppNotification) {
    const attempt = resetChatSession();
    closeMatchesDrawer();
    setCircleState("opening");
    setCircleError("");
    setSocialStage("chat");

    const match = await loadDreamMatch(notification.relatedMatchId);
    if (attempt !== chatAttemptRef.current) return;
    if (!match) {
      setDreamMatchState("empty");
      setCircleState("error");
      setCircleError("This Dream Circle could not be opened.");
      return;
    }

    if (!match.canReadTheirDream) {
      setCircleState("error");
      setCircleError("You can chat after both dreamers have agreed to share.");
      return;
    }

    try {
      const { data, error } = await supabase.from("dream_circles").select("id")
        .eq("related_match_id", match.id).maybeSingle<{ id: string }>();
      if (attempt !== chatAttemptRef.current) return;
      if (error || !data) throw new Error("This Dream Circle could not be opened.");
      circleIdRef.current = data.id;
      setActiveCircleId(data.id);
      if (await loadCircleMessages(data.id) && attempt === chatAttemptRef.current) {
        setCircleState("ready");
        void markNotificationRead(notification);
      }
    } catch {
      if (attempt !== chatAttemptRef.current) return;
      setCircleState("error");
      setCircleError("This Dream Circle could not be opened.");
    }
  }

  function resetChatSession() {
    dreamMatchAttemptRef.current++;
    setDreamMatchState(activeDreamMatch ? "ready" : "idle");
    circleIdRef.current = null;
    sendingChatRef.current = false;
    setActiveCircleId(null);
    setChatMessages([]);
    setChatDraft("");
    setChatMinimized(false);
    setChatSending(false);
    return ++chatAttemptRef.current;
  }

  function closeChatFlow(stage: SocialStage = "none") {
    resetChatSession();
    setSocialStage(stage);
  }

  function openShareChoice() {
    if (!activeDreamMatch?.yourDream?.id) {
      setCircleState("error");
      setCircleError("This dream match could not load your dream entry. Please close it and try again.");
      setSocialStage("share");
      return;
    }

    setCircleState("idle");
    setCircleError("");
    setSocialStage("share");
  }

  async function loadCircleMessages(circleId: string, options: LoadCircleMessagesOptions = {}) {
    const attempt = chatAttemptRef.current;
    const { data, error } = await supabase
      .from("circle_messages")
      .select(circleMessageFields)
      .eq("circle_id", circleId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(circleMessageLimit)
      .returns<DbCircleMessage[]>();

    if (circleIdRef.current !== circleId || attempt !== chatAttemptRef.current) return false;
    if (error) {
      if (!options.quiet) {
        setCircleState("error");
        setCircleError(error.message);
        setChatMessages([]);
      }
      return false;
    }

    mergeSavedChatMessages(circleId, data || []);
    if (!options.quiet) setCircleError("");
    return true;
  }

  const mergeSavedChatMessages = useCallback((circleId: string, messages: DbCircleMessage[]) => {
    if (circleIdRef.current !== circleId || !messages.length) return;
    const incoming = messages.filter((message) => message.circle_id === circleId).map((message) => messageFromDb(message, user.id));
    if (incoming.length) setChatMessages((current) => mergeCircleMessages(current, incoming));
  }, [user.id]);

  useCircleMessageBroadcast(
    socialStage === "chat" && circleState === "ready" && !chatMinimized ? activeCircleId : null,
    mergeSavedChatMessages,
  );

  async function openDreamCircle() {
    const matchToOpen = activeDreamMatch;
    if (!matchToOpen) return;
    const attempt = resetChatSession();
    setCircleState("opening");
    setCircleError("");

    try {
      if (!matchToOpen.yourDream?.id) {
        throw new Error("This match is missing your dream entry. Please close it and try from the latest match notification.");
      }

      const { data } = await supabase.auth.getSession();
      const accessToken = data.session?.access_token || accessTokenRef.current;
      if (!accessToken) throw new Error("Sign in again to open Dream Circle.");

      const response = await fetch("/api/dream-circle", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          action: "open",
          matchId: matchToOpen.id,
          entryId: matchToOpen.yourDream.id,
          anonymous: shareAnonymously,
        }),
      });
      const result = await readJsonResponse<{ circleId?: string; error?: string }>(response);
      if (attempt !== chatAttemptRef.current) return;
      if (!response.ok || !result.circleId || result.error) throw new Error(result.error || "Dream Circle could not open.");

      circleIdRef.current = result.circleId;
      setActiveCircleId(result.circleId);
      const [, messagesLoaded] = await Promise.all([loadDreamMatch(matchToOpen.id), loadCircleMessages(result.circleId)]);
      if (attempt !== chatAttemptRef.current || !messagesLoaded) return;
      setCircleState("ready");
      setSocialStage("chat");
    } catch (error) {
      if (attempt !== chatAttemptRef.current) return;
      setCircleState("error");
      setCircleError(error instanceof Error ? error.message : "Dream Circle could not open.");
    }
  }

  async function sendChatMessage() {
    const attempt = chatAttemptRef.current;
    const currentCircleId = activeCircleId;
    const nextMessage = chatDraft.trim();
    if (!nextMessage || !currentCircleId || circleState !== "ready" || sendingChatRef.current) return;
    sendingChatRef.current = true;
    setChatSending(true);
    setCircleError("");

    try {
      const { data } = await supabase.auth.getSession();
      const accessToken = data.session?.access_token || accessTokenRef.current;
      if (!accessToken) throw new Error("Sign in again to send this message.");

      const response = await fetch("/api/dream-circle", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          action: "message",
          circleId: currentCircleId,
          content: nextMessage,
        }),
      });
      const result = await readJsonResponse<{ messageId?: string; message?: DbCircleMessage; error?: string }>(response);
      if (attempt !== chatAttemptRef.current) return;
      if (!response.ok || result.error) throw new Error(result.error || "Message could not be sent.");
      setChatDraft((current) => current.trim() === nextMessage ? "" : current);
      if (result.message) mergeSavedChatMessages(currentCircleId, [result.message]);
      else await loadCircleMessages(currentCircleId, { quiet: true });
    } catch (error) {
      if (attempt === chatAttemptRef.current) setCircleError(error instanceof Error ? error.message : "Message could not be sent.");
    } finally {
      if (attempt === chatAttemptRef.current) {
        sendingChatRef.current = false;
        setChatSending(false);
      }
    }
  }

  async function deleteEntry(target: JournalEntry) {
    if (deletingEntryRef.current) return;
    deletingEntryRef.current = target.id;
    setDeletingId(target.id);
    setDeleteError("");

    try {
      if (target.id === selectedEntryId) await saveRequestRef.current;
      const { data, error } = await supabase
        .from("journal_entries")
        .delete()
        .eq("id", target.id)
        .eq("user_id", user.id)
        .select("id")
        .maybeSingle();

      if (error || !data) {
        setDeleteError("Could not delete this entry. Try again.");
        return;
      }

      setEntries((current) => current.filter((item) => item.id !== target.id));
      archive.remove(target.id);
      localStorage.removeItem(draftKeyFor(target.id));
      if (archiveEntry?.id === target.id) {
        setArchiveEntry(null);
      }
      if (target.id === selectedEntryId) resetEditor();
      setDeleteTarget(null);
      window.requestAnimationFrame(() => archiveHeadingRef.current?.focus());
      void loadEntries();
    } catch {
      setDeleteError("Could not delete this entry. Try again.");
    } finally {
      deletingEntryRef.current = null;
      setDeletingId(null);
    }
  }

  function resetEditor() {
    setEntry(null);
    setSelectedEntryId(null);
    setSelectedDate(today);
    updateEditorContent("");
    setInsight(emptyInsight);
    setSaveState("idle");
    setIssue(null);
  }

  async function switchEditorAfterSave(openEntry: (canReplaceEditor: () => boolean) => void | Promise<void>) {
    if (switchingEditorRef.current) return;
    const startingContent = editorContentRef.current;
    const canReplaceEditor = () => editorContentRef.current === startingContent;
    switchingEditorRef.current = true;
    try {
      if (await persist() && canReplaceEditor()) await openEntry(canReplaceEditor);
    } finally {
      switchingEditorRef.current = false;
    }
  }

  function openFreshTodayEntry() {
    closeFloatingPanels();
    void switchEditorAfterSave(() => {
      resetEditor();
      window.setTimeout(() => editorRef.current?.focus(), 100);
    });
  }

  async function generateMemoryImage() {
    if (!entry || !content.trim()) return;
    setImageState("generating");
    setImageError("");

    try {
      const response = await fetch("/api/generate-image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content, prompt: insight.imagePrompt }),
      });
      const result = (await response.json()) as { imageUrl?: string; error?: string; source?: "gemini" | "fallback"; warning?: string };
      if (!response.ok || !result.imageUrl) throw new Error(result.error || "Image generation failed.");

      const { data, error } = await supabase
        .from("journal_entries")
        .update({ image_url: result.imageUrl })
        .eq("id", entry.id)
        .eq("user_id", user.id)
        .select("*")
        .single();
      if (error) throw error;
      if (data) setEntry(data as JournalEntry);
      await loadEntries();
      if (result.source === "fallback" && result.warning) {
        setImageState("warning");
        setImageError(result.warning);
      } else {
        setImageState("idle");
      }
    } catch (error) {
      setImageState("error");
      setImageError(error instanceof Error ? error.message : "Image generation failed.");
    }
  }

  function downloadMemoryImage() {
    if (!entry?.image_url) return;
    const link = document.createElement("a");
    link.href = entry.image_url;
    link.download = `mangdiary-memory-${entry.entry_date}.${imageExtension(entry.image_url)}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  async function saveProfile(section: ProfileSaveSection) {
    if (profileState === "loading" || profileState === "saving" || avatarState === "uploading") return;

    setProfileSaveSection(section);
    const normalized = normalizeProfileForm(profileForm);
    const validationError = section === "profile" ? validateProfileForm(normalized) : "";

    if (validationError) {
      setProfileState("error");
      setProfileError(validationError);
      return;
    }

    setProfileState("saving");
    setProfileError("");

    const changes = section === "privacy"
      ? { matching_enabled: normalized.matching_enabled }
      : {
          username: nullableProfileValue(normalized.username),
          display_name: nullableProfileValue(normalized.display_name),
          bio: nullableProfileValue(normalized.bio),
          instagram_handle: nullableProfileValue(stripHandlePrefix(normalized.instagram_handle)),
          tiktok_handle: nullableProfileValue(stripHandlePrefix(normalized.tiktok_handle)),
          extra_links: buildExtraLinks(normalized),
        };
    try {
      const { data, error } = await supabase.from("profiles")
        .upsert({ id: user.id, ...changes, updated_at: new Date().toISOString() }, { onConflict: "id" })
        .select("*")
        .single();
      if (error) throw error;

      const nextProfile = data as UserProfile;
      setProfile(nextProfile);
      const savedForm = profileFormFromUser(user, nextProfile);
      setProfileForm((current) => section === "privacy"
        ? { ...current, matching_enabled: savedForm.matching_enabled }
        : { ...savedForm, matching_enabled: current.matching_enabled });
      setProfileState("idle");
      closeProfile();
    } catch (error) {
      setProfileState("error");
      setProfileError(profileIssue(profileErrorMessage(error)));
      return;
    }

    if (section === "profile") {
      void supabase.auth.updateUser({
        data: {
          display_name: normalized.display_name || undefined,
          full_name: normalized.display_name || undefined,
          username: normalized.username || undefined,
        },
      });
    }
  }

  async function uploadProfileAvatar(file: File) {
    if (profileState === "loading" || profileState === "saving" || avatarState === "uploading") return;
    if (!file.type.startsWith("image/")) {
      setAvatarState("error");
      setAvatarError("Choose an image file.");
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setAvatarState("error");
      setAvatarError("Profile image must be smaller than 4 MB.");
      return;
    }

    setAvatarState("uploading");
    setAvatarError("");

    try {
      const extension = avatarFileExtension(file);
      const path = `${user.id}/avatar-${Date.now()}.${extension}`;
      const { error: uploadError } = await supabase.storage.from("avatars").upload(path, file, {
        cacheControl: "3600",
        upsert: false,
      });
      if (uploadError) throw uploadError;

      const { data: publicData } = supabase.storage.from("avatars").getPublicUrl(path);
      const avatarUrl = publicData.publicUrl;
      const { data, error } = await supabase
        .from("profiles")
        .upsert(
          {
            id: user.id,
            avatar_url: avatarUrl,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "id" },
        )
        .select("*")
        .single();
      if (error) throw error;

      if (data) {
        const nextProfile = data as UserProfile;
        setProfile(nextProfile);
      }
      await supabase.auth.updateUser({ data: { avatar_url: avatarUrl, picture: avatarUrl } });
      setAvatarState("idle");
    } catch (error) {
      setAvatarState("error");
      setAvatarError(profileIssue(profileErrorMessage(error, "Profile image could not be uploaded.")));
    }
  }

  async function updateAccountPassword() {
    const nextPassword = passwordForm.password;
    if (nextPassword.length < 8) {
      setPasswordState("error");
      setPasswordError("Password must be at least 8 characters.");
      return;
    }
    if (nextPassword !== passwordForm.confirmPassword) {
      setPasswordState("error");
      setPasswordError("Passwords do not match.");
      return;
    }

    setPasswordState("saving");
    setPasswordError("");
    try {
      const { error } = await supabase.auth.updateUser({ password: nextPassword });
      if (error) throw error;
    } catch (error) {
      setPasswordState("error");
      setPasswordError(profileErrorMessage(error, "Password could not be updated. Try again."));
      return;
    }

    setPasswordForm({ password: "", confirmPassword: "" });
    setPasswordState("saved");
    window.setTimeout(() => setPasswordState("idle"), 1800);
  }

  function closeFloatingPanels() {
    setTimelineOpen(false);
    closeMatchesDrawer();
    closeProfile();
  }

  function closeProfile() {
    setProfileOpen(false);
    setPasswordForm({ password: "", confirmPassword: "" });
    setPasswordError("");
    if (passwordState !== "saving") setPasswordState("idle");
  }

  function closeArchiveReader() {
    setArchiveEntry(null);
    setArchiveDetail(null);
    const opener = archiveRowRef.current;
    archiveRowRef.current = null;
    window.requestAnimationFrame(() => opener?.focus({ preventScroll: true }));
  }

  function openArchiveEntry(item: JournalEntry, opener: HTMLButtonElement) {
    if (item.entry_date === today) {
      setTimelineOpen(false);
      if (item.id !== selectedEntryId) void switchEditorAfterSave(() => applyEntry(item));
      return;
    }
    openDiaryReader(item, opener);
  }

  function openDiaryReader(item: JournalEntry, opener: HTMLButtonElement, detail: ArchiveDetail | null = null) {
    archiveRowRef.current = opener;
    setArchiveDetail(detail);
    setArchiveEntry(item);
  }

  return (
    <main className={`app-shell theme-${theme}${socialStage === "chat" ? (chatMinimized ? " chat-dock-minimized" : " chat-dock-open") : ""}`}>
      <div className="paper-grain" />

      <AnimatePresence>
        {archiveEntry ? (
          <OverlayLayer className="diary-overlay" label="Diary entry" onClose={closeArchiveReader}>
            <ArchiveDiaryOverlay
              key={archiveEntry.id}
              entry={archiveEntry}
              detail={archiveDetail}
              onClose={closeArchiveReader}
            />
          </OverlayLayer>
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {matchesOpen ? (
          <OverlayLayer className={archiveEntry ? "notification-overlay archive-suspended" : "notification-overlay"} label="Matches inbox" onClose={closeMatchesDrawer}>
            <DreamMatchesDrawer
              items={notifications}
              loading={!inboxLoaded}
              error={inboxError}
              activityLoadingId={activityLoadingId}
              activityError={activityError}
              onRetry={() => void loadNotifications()}
              onClose={closeMatchesDrawer}
              onOpenDreamMatch={openDreamMatchFlow}
              onOpenMessage={openMessageNotification}
              onOpenActivity={openActivityEntry}
              onReadNotification={markNotificationRead}
            />
          </OverlayLayer>
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {socialStage === "consent" ? (
          <MatchConsentOverlay
            loading={dreamMatchState === "loading"}
            onClose={() => closeChatFlow()}
            onAccept={openShareChoice}
            onDecline={() => closeChatFlow()}
          />
        ) : null}
        {socialStage === "share" ? (
          <ShareDreamOverlay
            dream={selectedShareDream}
            anonymous={shareAnonymously}
            state={circleState}
            error={circleError}
            onBack={() => closeChatFlow("consent")}
            onClose={() => closeChatFlow()}
            onAnonymousChange={setShareAnonymously}
            onShare={() => openDreamCircle()}
          />
        ) : null}
        {socialStage === "chat" ? (
          <DreamCircleChat
            circleId={activeCircleId}
            currentUserId={user.id}
            minimized={chatMinimized}
            sending={chatSending}
            yourDream={selectedShareDream}
            theirDream={matchedOtherDream}
            currentUserAnonymous={activeDreamMatch?.currentUserAnonymous ?? shareAnonymously}
            otherUserAnonymous={activeDreamMatch?.otherUserAnonymous ?? true}
            messages={chatMessages}
            draft={chatDraft}
            currentUserName={profileForm.display_name || profileForm.username || user.email?.split("@")[0] || "You"}
            currentUserAvatar={profileAvatar(user, profile)}
            currentUserInitials={profileInitials(user, profileForm)}
            otherUserName={activeDreamMatch?.otherProfile.displayName || "Matched dreamer"}
            otherUserAvatar={activeDreamMatch?.otherProfile.avatarUrl || ""}
            state={circleState}
            error={circleError}
            onBack={() => closeChatFlow()}
            onMinimizedChange={setChatMinimized}
            onDraftChange={setChatDraft}
            onSend={sendChatMessage}
          />
        ) : null}
      </AnimatePresence>

      {deleteTarget ? (
        <DeleteEntryDialog
          entry={deleteTarget}
          deleting={deletingId === deleteTarget.id}
          error={deleteError}
          onCancel={() => setDeleteTarget(null)}
          onConfirm={() => void deleteEntry(deleteTarget)}
        />
      ) : null}

      <AnimatePresence>
        {timelineOpen ? (
          <OverlayLayer className={archiveEntry ? "command-overlay archive-suspended" : "command-overlay"} label="Dream archive" onClose={() => setTimelineOpen(false)}>
            <motion.aside
              className="timeline"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            >
              <div className="timeline-head overlay-panel-head">
                <h2 className="timeline-title" ref={archiveHeadingRef} tabIndex={-1}>Dream archive</h2>
                <div className="archive-head-actions">
                  <button className="archive-today" type="button" onClick={() => {
                    closeFloatingPanels();
                    void switchEditorAfterSave((canReplaceEditor) => loadEntryForDate(today, canReplaceEditor));
                  }}>
                    <Home size={14} /> Today
                  </button>
                  <button className="icon-button" type="button" onClick={() => setTimelineOpen(false)} aria-label="Close archive" data-overlay-focus>
                    <CloseIcon />
                  </button>
                </div>
              </div>
              <div className="menu-actions command-tabs">
                <button
                  className={commandView === "archive" ? "active" : ""}
                  type="button"
                  aria-pressed={commandView === "archive"}
                  onClick={() => setCommandView("archive")}
                >
                  <BookOpen />
                  <span>Archive</span>
                </button>
                <button className={commandView === "insights" ? "active" : ""} type="button" aria-pressed={commandView === "insights"} onClick={() => setCommandView("insights")}>
                  <Sparkles />
                  <span>AI Insights</span>
                </button>
                <button className={commandView === "analytics" ? "active" : ""} type="button" aria-pressed={commandView === "analytics"} onClick={() => setCommandView("analytics")}>
                  <BarChart3 />
                  <span>Analytics</span>
                </button>
              </div>
              {commandView !== "archive" ? <EntryFilterTabs value={entryFilter} onChange={setEntryFilter} /> : null}
              {commandView === "archive" ? (
                <>
                  <div className="entry-filter archive-filter" role="group" aria-label="Archive date range">
                    {(["all", "daily", "weekly", "monthly"] as const).map((filter) => (
                      <button
                        key={filter}
                        className={archiveFilter === filter ? "active" : ""}
                        type="button"
                        aria-pressed={archiveFilter === filter}
                        onClick={() => {
                          setQuery("");
                          setArchiveFilter(filter);
                          if (filter !== "all") setEntryFilter(filter);
                        }}
                      >
                        {filter === "all" ? "All entries" : filter}
                      </button>
                    ))}
                  </div>
                  <div className="search-box">
                    <Search size={16} aria-hidden="true" />
                    <input
                      type="search"
                      value={query}
                      maxLength={160}
                      onChange={(event) => {
                        setQuery(event.target.value);
                        if (event.target.value.trim()) setArchiveFilter("all");
                      }}
                      placeholder="Search all entries"
                      aria-label="Search all entries"
                    />
                    {query ? (
                      <button className="archive-search-clear" type="button" onClick={() => setQuery("")} aria-label="Clear search" title="Clear search">
                        <CloseIcon />
                      </button>
                    ) : null}
                    <button type="button" onClick={openFreshTodayEntry} aria-label="New entry">
                      <Plus />
                    </button>
                  </div>
                  <div className="archive-groups">
                    {archiveGroups.map(([date, items]) => (
                      <section key={date}>
                        <h3 className="archive-date"><time dateTime={date}>{date === today ? "Today" : longDate(date)}</time></h3>
                        <div className="timeline-list">
                          {items.map((item) => (
                            <ArchiveEntryRow
                              key={item.id}
                              entry={item}
                              active={item.id === selectedEntryId}
                              onOpen={(opener) => openArchiveEntry(item, opener)}
                              onDelete={() => {
                                setDeleteError("");
                                setDeleteTarget(item);
                              }}
                            />
                          ))}
                        </div>
                      </section>
                    ))}
                  </div>
                  {archive.loading && archive.rows.length === 0 ? <p className="timeline-empty" role="status">Loading entries...</p> : null}
                  {archive.error ? (
                    <div className="archive-list-footer">
                      <p className="timeline-empty" role="status">Could not load entries.</p>
                      <button type="button" onClick={archive.retry}>Retry</button>
                    </div>
                  ) : null}
                  {!archive.loading && !archive.error && archive.rows.length === 0 ? (
                    <p className="timeline-empty" role="status">{query.trim() ? "No matching entries." : archiveFilter === "all" ? "No saved entries yet." : "No entries in this range."}</p>
                  ) : null}
                  {!archive.error && archive.canLoadMore ? (
                    <div className="archive-list-footer">
                      <button type="button" onClick={archive.loadMore} disabled={archive.loading}>
                        {archive.loading ? "Loading..." : "Load older entries"}
                      </button>
                    </div>
                  ) : null}
                </>
              ) : null}
              {commandView !== "archive" && range.status !== "ready" ? (
                <div className="command-panel range-status">
                  {range.status === "loading" ? <p role="status">Loading selected dates...</p> : (
                    <>
                      <p role="alert">Could not load entries for these dates.</p>
                      <button type="button" onClick={range.retry}>Try again</button>
                    </>
                  )}
                </div>
              ) : null}
              {commandView === "insights" && range.status === "ready" ? (
                <RangeInsightPanel
                  filter={entryFilter}
                  entryCount={rangeAnalytics.entries}
                  insight={rangeInsightFilter === entryFilter ? rangeInsight : emptyInsight}
                  state={rangeInsightFilter === entryFilter ? rangeInsightState : "idle"}
                  error={rangeInsightFilter === entryFilter ? rangeInsightError : ""}
                  onReflect={() => void runRangeInsights()}
                />
              ) : null}
              {commandView === "analytics" && range.status === "ready" ? <RangeAnalyticsPanel analytics={rangeAnalytics} /> : null}
            </motion.aside>
          </OverlayLayer>
        ) : null}
      </AnimatePresence>

      <AnimatePresence>
        {profileOpen ? (
          <OverlayLayer className="profile-overlay" label="Profile settings" onClose={closeProfile}>
            <ProfilePanel
              user={user}
              profile={profile}
              form={profileForm}
              state={profileState}
              saveSection={profileSaveSection}
              error={profileError}
              avatarState={avatarState}
              avatarError={avatarError}
              passwordForm={passwordForm}
              passwordState={passwordState}
              passwordError={passwordError}
              onChange={setProfileForm}
              onSave={saveProfile}
              onAvatarUpload={(file) => void uploadProfileAvatar(file)}
              onPasswordChange={setPasswordForm}
              onPasswordSave={() => void updateAccountPassword()}
              onClose={closeProfile}
              onSignOut={() => supabase.auth.signOut()}
            />
          </OverlayLayer>
        ) : null}
      </AnimatePresence>

      <div className="journal-layout">
        <section className="journal-page">
          {issue ? <IssueNotice issue={issue} /> : null}
          <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="entry-heading">
            <h1>{greeting()}</h1>
            <time>{longDate(selectedDate)}</time>
          </motion.div>

          {entry?.image_url ? (
            <figure className="memory-image">
              <img src={entry.image_url} alt="Generated memory visualization" />
              <div className="memory-image-actions">
                <button type="button" onClick={generateMemoryImage} disabled={imageState === "generating"} aria-label="Regenerate memory image">
                  <Image size={16} />
                </button>
                <button type="button" onClick={downloadMemoryImage} aria-label="Download memory image">
                  <Download size={16} />
                </button>
              </div>
            </figure>
          ) : null}

          <textarea
            ref={editorRef}
            value={content}
            onChange={(event) => updateEditorContent(event.target.value)}
            placeholder="How are you feeling today?"
            className="journal-editor"
            aria-label="Journal entry"
          />

          <footer className="entry-actions">
            <div className="voice-control">
              <button
                className={speech.isListening ? "voice-button listening" : "voice-button"}
                type="button"
                onClick={speech.isListening ? speech.stop : speech.start}
                disabled={!speech.supported}
                aria-label={speech.isListening ? "Stop dictation" : "Start dictation"}
                title={speech.supported ? (speech.isListening ? "Stop dictation" : "Start dictation") : "Dictation is unavailable in this browser"}
              >
                <Mic />
              </button>
              <div className={speech.transcript ? "live-transcript active" : "live-transcript"} aria-live="polite">
                {speech.transcript || " "}
              </div>
              {!speech.supported ? <span className="voice-note">Dictation unavailable</span> : null}
            </div>
            <div className="save-cluster">
              <button className="save-now-button" type="button" onClick={() => void persist()} disabled={saveState === "saving"}>
                {saveState === "error" ? "Retry save" : "Save now"}
              </button>
              <SaveStatus state={saveState} />
            </div>
          </footer>

          <ReflectionPanel insight={insight} state={insightState} error={insightError} onReflect={() => refreshInsight(true)} />

          {canGenerateMemoryImage && !entry?.image_url ? (
            <button className="image-button" type="button" onClick={generateMemoryImage} disabled={imageState === "generating"}>
              <Image size={18} />
              {imageState === "generating" ? "Generating..." : "Generate Memory Image"}
            </button>
          ) : null}

          {imageState === "warning" ? <p className="image-note">{imageError}</p> : null}
          {imageState === "error" ? <p className="image-error">{imageError}</p> : null}

          {memory ? (
            <aside className="memory-revisit">
              <span>{memory.entry_date === dateYearsAgo(1) ? "One Year Ago Today" : "Six Months Ago"}</span>
              <p>{memory.summary || memory.content.slice(0, 180)}</p>
            </aside>
          ) : null}

          <section className="periods">
            {weekly ? <PeriodCard icon={<Sparkles />} title="This Week" body={weekly} /> : null}
            {monthly ? <PeriodCard icon={<Moon />} title="This Month" body={monthly} /> : null}
          </section>
          <LegalFooter />
        </section>
      </div>
      <BottomNav
        onHome={openFreshTodayEntry}
        onJournal={() => {
          setCommandView("archive");
          setTimelineOpen(true);
          closeProfile();
          closeMatchesDrawer();
        }}
        onMatches={() => {
          openMatchesDrawer();
        }}
        onProfile={() => {
          setProfileOpen(true);
          setTimelineOpen(false);
          closeMatchesDrawer();
        }}
        profileAvatarUrl={profileAvatar(user, profile)}
        unreadInboxCount={unreadInboxCount}
      />
      <button className="new-entry-fab" type="button" onClick={openFreshTodayEntry} aria-label="New entry" title="New entry">
        <Plus />
      </button>
    </main>
  );
}

function ArchiveEntryRow({ entry, active, onOpen, onDelete }: {
  entry: JournalEntry;
  active: boolean;
  onOpen: (opener: HTMLButtonElement) => void;
  onDelete: () => void;
}) {
  const title = entryTitle(entry);
  const createdTime = new Date(entry.created_at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

  return (
    <div className={active ? "timeline-entry active" : "timeline-entry"}>
      <button className="timeline-item" type="button" onClick={(event) => onOpen(event.currentTarget)}>
        {entry.image_url ? <img src={entry.image_url} alt="" loading="lazy" /> : <Cloud className="timeline-cloud" size={18} />}
        <span>{title}</span>
        <time dateTime={entry.created_at}>{createdTime}</time>
        <small>{entry.summary || entry.content || "A quiet page"}</small>
      </button>
      <button className="timeline-delete" type="button" onClick={onDelete} aria-label={`Delete ${title}`} title="Delete entry">
        <Trash2 size={16} aria-hidden="true" />
      </button>
    </div>
  );
}

function DeleteEntryDialog({
  entry,
  deleting,
  error,
  onCancel,
  onConfirm,
}: {
  entry: JournalEntry;
  deleting: boolean;
  error: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    cancelRef.current?.focus();
    return () => dialog.close();
  }, []);

  function dismiss() {
    if (deleting) return;
    dialogRef.current?.close();
    onCancel();
  }

  return (
    <dialog
      ref={dialogRef}
      className="delete-entry-dialog"
      aria-labelledby="delete-entry-title"
      aria-describedby="delete-entry-description"
      onCancel={(event) => {
        event.preventDefault();
        dismiss();
      }}
    >
      <h2 id="delete-entry-title">Delete this entry?</h2>
      <div className="delete-entry-preview">
        <strong>{entryTitle(entry)}</strong>
        <time dateTime={entry.entry_date}>{longDate(entry.entry_date)}</time>
      </div>
      <p id="delete-entry-description">This permanently removes the entry from your journal.</p>
      {error ? <p className="delete-entry-error" role="alert">{error}</p> : null}
      <div className="delete-entry-actions">
        <button ref={cancelRef} type="button" onClick={dismiss} disabled={deleting}>Cancel</button>
        <button className="delete-entry-confirm" type="button" onClick={onConfirm} disabled={deleting}>
          {deleting ? "Deleting..." : "Delete entry"}
        </button>
      </div>
    </dialog>
  );
}

function SaveStatus({ state }: { state: SaveState }) {
  if (state === "saving") return <span className="save-status">Saving...</span>;
  if (state === "saved") return <span className="save-status">Saved <Check size={14} /></span>;
  if (state === "error") return <span className="save-status error">Save failed</span>;
  return <span className="save-status">Ready</span>;
}

function IssueNotice({ issue }: { issue: AppIssue }) {
  return (
    <section className="issue-notice" role="alert">
      <strong>{issue.title}</strong>
      <p>{issue.detail}</p>
    </section>
  );
}

function LegalFooter() {
  const [openDoc, setOpenDoc] = useState<LegalDocKey | null>(null);
  const links: Array<{ key: LegalDocKey; label: string }> = [
    { key: "terms", label: "Terms" },
    { key: "privacy", label: "Privacy" },
    { key: "cookies", label: "Cookies" },
    { key: "ai", label: "AI Notice" },
    { key: "contact", label: "Contact" },
  ];

  return (
    <>
      <footer className="legal-footer" aria-label="Legal links">
        {links.map((link) => (
          <button key={link.key} type="button" onClick={() => setOpenDoc(link.key)}>
            {link.label}
          </button>
        ))}
      </footer>
      <AnimatePresence>
        {openDoc ? <LegalDocumentOverlay documentKey={openDoc} onClose={() => setOpenDoc(null)} /> : null}
      </AnimatePresence>
    </>
  );
}

function LegalDocumentOverlay({ documentKey, onClose }: { documentKey: LegalDocKey; onClose: () => void }) {
  const document = legalDocuments[documentKey];

  return (
    <OverlayLayer className="legal-overlay" label={document.title} onClose={onClose}>
      <motion.article
        className="legal-panel"
        initial={{ opacity: 0, y: 18, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 18, scale: 0.98 }}
        transition={{ duration: 0.2 }}
        aria-label={document.title}
      >
        <div className="legal-panel-head overlay-panel-head">
          <div>
            <span>MangDiary</span>
            <h2>{document.title}</h2>
            <small>Effective {document.updated}</small>
          </div>
          <button className="icon-button" type="button" onClick={onClose} aria-label="Close legal document" data-overlay-focus>
            <CloseIcon />
          </button>
        </div>
        <p className="legal-intro">{document.intro}</p>
        <div className="legal-sections">
          {document.sections.map((section) => (
            <section key={section.heading}>
              <h3>{section.heading}</h3>
              {section.body.map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
            </section>
          ))}
        </div>
      </motion.article>
    </OverlayLayer>
  );
}

function OverlayLayer({
  children,
  className,
  label,
  onClose,
}: {
  children: ReactNode;
  className: string;
  label: string;
  onClose: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const pressedBackdrop = useRef(false);
  const isPresent = useIsPresent();

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || !isPresent) return;
    dialog.showModal();
    dialog.querySelector<HTMLElement>("[data-overlay-focus]")?.focus({ preventScroll: true });
    return () => dialog.close();
  }, [isPresent]);

  return (
    <dialog
      ref={dialogRef}
      className={`overlay-layer ${className}`}
      aria-label={label}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onPointerDown={(event) => {
        pressedBackdrop.current = event.target === event.currentTarget;
      }}
      onClick={(event) => {
        const dismiss = pressedBackdrop.current && event.target === event.currentTarget;
        pressedBackdrop.current = false;
        if (dismiss) onClose();
      }}
    >
      {children}
    </dialog>
  );
}

function ArchiveDiaryOverlay({
  entry,
  detail,
  onClose,
}: {
  entry: JournalEntry;
  detail: ArchiveDetail | null;
  onClose: () => void;
}) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const [readerScroll, setReaderScroll] = useState(0);
  const pageRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const shareRef = useRef<HTMLButtonElement>(null);
  const shouldRestoreFocus = useRef(false);
  const title = entryTitle(entry);

  useLayoutEffect(() => {
    if (previewOpen) headingRef.current?.focus({ preventScroll: true });
    else if (shouldRestoreFocus.current) {
      shouldRestoreFocus.current = false;
      if (pageRef.current) pageRef.current.scrollTop = readerScroll;
      shareRef.current?.focus({ preventScroll: true });
    }
  }, [previewOpen, readerScroll]);

  return (
    <motion.article
      className="archive-reader"
      initial={{ opacity: 0, y: 18, scale: 0.98 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 18, scale: 0.98 }}
      transition={{ duration: 0.2 }}
      aria-label={`Diary entry from ${longDate(entry.entry_date)}`}
    >
      <div className={`archive-reader-head${previewOpen ? " archive-export-head" : ""}`}>
        {previewOpen ? (
          <button className="icon-button archive-preview-back" type="button" onClick={() => setPreviewOpen(false)} aria-label="Back to diary entry">
            <ArrowLeft size={18} />
          </button>
        ) : null}
        <div>
          {previewOpen ? null : <span>Diary archive</span>}
          <h2 ref={headingRef} tabIndex={-1}>{previewOpen ? "Image preview" : title}</h2>
          {previewOpen ? null : <small>{longDate(entry.entry_date)}</small>}
        </div>
        <button className="icon-button archive-close" type="button" onClick={onClose} aria-label="Close diary entry" data-overlay-focus>
          <CloseIcon />
        </button>
      </div>

      {previewOpen ? <DiaryExportPreview entry={entry} title={title} /> : (
        <>
          <div ref={pageRef} className="archive-reader-page" tabIndex={0} role="region" aria-label="Diary page">
            {detail === "reflection" && entry.reflection ? (
              <section className="archive-activity-detail">
                <h3>Reflection</h3>
                <p>{entry.reflection}</p>
              </section>
            ) : null}
            {detail === "image" && entry.image_url ? (
              <section className="archive-activity-detail">
                <h3>Memory image</h3>
                <img src={entry.image_url} alt="Generated memory visualization" />
              </section>
            ) : null}
            <div className="archive-page-meta">
              <span>Page saved</span>
              <strong>{editedDateTime(entry.updated_at || entry.created_at, false)}</strong>
            </div>
            <div className="archive-page-paper">
              <p>{entry.content.trim() || "This page was saved without text."}</p>
            </div>
            {entry.summary || entry.mood || (entry.themes || []).length ? (
              <div className="archive-page-notes">
                {entry.summary ? (
                  <section>
                    <span>Summary</span>
                    <p>{entry.summary}</p>
                  </section>
                ) : null}
                {entry.mood ? (
                  <section>
                    <span>Mood</span>
                    <p>{entry.mood}</p>
                  </section>
                ) : null}
                {(entry.themes || []).length ? (
                  <section>
                    <span>Themes</span>
                    <div className="archive-theme-list">
                      {entry.themes.map((theme) => (
                        <em key={theme}>{theme}</em>
                      ))}
                    </div>
                  </section>
                ) : null}
              </div>
            ) : null}
          </div>

          <div className="archive-reader-actions">
            <button ref={shareRef} className="archive-share-button" type="button" onClick={() => {
              setReaderScroll(pageRef.current?.scrollTop ?? 0);
              shouldRestoreFocus.current = true;
              setPreviewOpen(true);
            }}>
              <Share2 size={16} />
              Share as image
            </button>
          </div>
        </>
      )}
    </motion.article>
  );
}

function BottomNav({
  onHome,
  onJournal,
  onMatches,
  onProfile,
  profileAvatarUrl,
  unreadInboxCount,
}: {
  onHome: () => void;
  onJournal: () => void;
  onMatches: () => void;
  onProfile: () => void;
  profileAvatarUrl: string;
  unreadInboxCount: number;
}) {
  return (
    <nav className="bottom-nav" aria-label="Primary navigation">
      <button type="button" onClick={onHome} aria-label="Home" title="Home">
        <Home />
      </button>
      <button type="button" onClick={onJournal} aria-label="Journal" title="Journal">
        <PenLine />
      </button>
      <button type="button" onClick={onMatches} aria-label={unreadInboxCount ? `Matches, ${unreadInboxCount} unread` : "Matches"} title="Matches">
        <Heart />
        {unreadInboxCount > 0 ? <span className="nav-badge" aria-hidden="true">{unreadInboxCount > 9 ? "9+" : unreadInboxCount}</span> : null}
      </button>
      <button type="button" onClick={onProfile} aria-label="Profile" title="Profile">
        {profileAvatarUrl ? <img className="bottom-nav-avatar" src={profileAvatarUrl} alt="" /> : <UserRound />}
      </button>
    </nav>
  );
}

const inboxTabs = [
  { id: "matches", label: "Matches", icon: Sparkles, empty: "If a dream matches overnight, it will show here." },
  { id: "whispers", label: "Whispers", icon: MessageCircle, empty: "Dream Circle conversations will show here." },
  { id: "activity", label: "Activity", icon: Bell, empty: "No activity yet." },
] as const;

function DreamMatchesDrawer({
  items,
  loading,
  error,
  activityLoadingId,
  activityError,
  onRetry,
  onClose,
  onOpenDreamMatch,
  onOpenMessage,
  onOpenActivity,
  onReadNotification,
}: {
  items: AppNotification[];
  loading: boolean;
  error: string;
  activityLoadingId: string | null;
  activityError: string;
  onRetry: () => void;
  onClose: () => void;
  onOpenDreamMatch: (item: AppNotification) => void;
  onOpenMessage: (item: AppNotification) => void;
  onOpenActivity: (item: AppNotification, opener: HTMLButtonElement) => void;
  onReadNotification: (item: AppNotification) => void;
}) {
  const inbox = useMemo(() => splitInbox(items), [items]);
  const [selectedFilter, setSelectedFilter] = useState<InboxFilter | null>(null);
  const [expandedItemId, setExpandedItemId] = useState<string | null>(null);
  const tabRefs = useRef<Partial<Record<InboxFilter, HTMLButtonElement | null>>>({});
  const initialFilter = inboxTabs.find(({ id }) => inbox[id].some((item) => item.unreadCount > 0))?.id
    ?? inboxTabs.find(({ id }) => inbox[id].length > 0)?.id
    ?? "matches";
  const activeFilter = selectedFilter ?? initialFilter;
  const filteredItems = inbox[activeFilter];

  useEffect(() => {
    if (!loading && !error) setSelectedFilter((current) => current ?? initialFilter);
  }, [error, initialFilter, loading]);

  const toggleItem = (id: string) => {
    setExpandedItemId((current) => (current === id ? null : id));
  };

  const renderNotificationItem = (item: AppNotification) => {
    const expanded = expandedItemId === item.id;
    const unread = item.unreadCount > 0;
    if (item.type === "dream_match") {
      return (
        <article className={unread ? "notification-item match-card unread" : "notification-item match-card"} key={item.id}>
          <button className="notification-item-header" type="button" aria-expanded={expanded} onClick={() => toggleItem(item.id)}>
            <div className="match-card-top">
              <div className="match-avatar-pair" aria-hidden="true">
                <span>U</span>
                <span>?</span>
              </div>
              <div className="match-card-title">
                <span>Dream match found</span>
                <strong>Unknown dreamer</strong>
              </div>
              <span className="match-score">{matchBadgeLabel(item.body)}</span>
            </div>
            <div className="notification-item-header-meta">
              <small>{item.time}</small>
              <span className="notification-item-chevron" aria-hidden="true">
                <ChevronDown />
              </span>
            </div>
          </button>

          {expanded ? (
            <div className="notification-item-details">
              <p className="match-card-body">{item.body}</p>

              <div className="match-preview-grid">
                <div>
                  <span>Your dream</span>
                  <p>{matchPreviewSummary(item.body)}</p>
                </div>
                <div>
                  <span>Their dream</span>
                  <p>Hidden until you both agree to share with each other.</p>
                </div>
              </div>

              <div className="notification-actions">
                <button type="button" onClick={() => { onReadNotification(item); setExpandedItemId(null); }}>Skip</button>
                <button type="button" onClick={() => onOpenDreamMatch(item)}>Explore connection</button>
              </div>
            </div>
          ) : null}
        </article>
      );
    }

    const whisper = item.type === "message";
    const expandable = !whisper && !item.relatedEntryId;
    return (
      <article className={unread ? "notification-item unread" : "notification-item"} key={item.id}>
        <button
          className="notification-item-header inbox-row"
          type="button"
          aria-expanded={expandable ? expanded : undefined}
          aria-busy={activityLoadingId === item.id}
          disabled={activityLoadingId === item.id}
          onClick={(event) => {
            if (whisper) onOpenMessage(item);
            else if (item.relatedEntryId) onOpenActivity(item, event.currentTarget);
            else {
              toggleItem(item.id);
              onReadNotification(item);
            }
          }}
        >
          <div className="whisper-card-top">
            <div className="notification-icon" aria-hidden="true">{notificationIcon(item.type)}</div>
            <div>
              <strong>{item.title}</strong>
              {item.body ? <span className={expanded ? "inbox-row-preview is-expanded" : "inbox-row-preview"}>{item.body}</span> : null}
            </div>
            {whisper && unread ? <span className="inbox-message-count" aria-label={`${item.unreadCount} unread messages`}>{item.unreadCount > 99 ? "99+" : item.unreadCount}</span> : null}
          </div>
          <div className="notification-item-header-meta">
            <small>{activityLoadingId === item.id ? "Opening entry..." : item.time}</small>
            {item.relatedEntryId ? <BookOpen size={15} aria-hidden="true" /> : null}
          </div>
        </button>
      </article>
    );
  };

  return (
    <motion.aside
      className="notification-drawer"
      initial={{ opacity: 0, x: 28 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 28 }}
      transition={{ duration: 0.22 }}
      aria-label="Dream matches"
    >
      <div className="notification-head overlay-panel-head">
        <h2>Matches</h2>
        <button className="icon-button" type="button" onClick={onClose} aria-label="Close matches" data-overlay-focus>
          <CloseIcon />
        </button>
      </div>

      <div className="notification-filters" role="tablist" aria-label="Inbox filters">
        {inboxTabs.map(({ id, label, icon: Icon }, index) => {
          const count = inbox[id].filter((item) => item.unreadCount > 0).length;
          return (
            <button
              key={id}
              ref={(node) => { tabRefs.current[id] = node; }}
              id={`inbox-tab-${id}`}
              className={activeFilter === id ? "active" : ""}
              type="button"
              role="tab"
              aria-controls="matches-inbox-panel"
              aria-selected={activeFilter === id}
              aria-label={`${label}, ${count} unread`}
              tabIndex={activeFilter === id ? 0 : -1}
              onClick={() => setSelectedFilter(id)}
              onKeyDown={(event) => {
                const nextIndex = event.key === "ArrowRight" ? (index + 1) % inboxTabs.length
                  : event.key === "ArrowLeft" ? (index + inboxTabs.length - 1) % inboxTabs.length
                  : event.key === "Home" ? 0 : event.key === "End" ? inboxTabs.length - 1 : -1;
                if (nextIndex === -1) return;
                event.preventDefault();
                const next = inboxTabs[nextIndex].id;
                setSelectedFilter(next);
                tabRefs.current[next]?.focus();
              }}
            >
              <Icon aria-hidden="true" />
              <span>{label}</span>
              <strong aria-hidden="true">{count > 99 ? "99+" : count}</strong>
            </button>
          );
        })}
      </div>

      <div className="notification-list" id="matches-inbox-panel" role="tabpanel" aria-labelledby={`inbox-tab-${activeFilter}`}>
        {loading ? <p className="notification-status" role="status">Loading inbox...</p> : null}
        {error ? (
          <div className="notification-status error inbox-error" role="alert">
            <span>{error}</span>
            <button type="button" onClick={onRetry}>Retry</button>
          </div>
        ) : null}
        {activeFilter === "activity" && activityError ? <p className="notification-status error" role="alert">{activityError}</p> : null}
        {!loading && !error && filteredItems.length === 0 ? (
          <p className="notification-status">{inboxTabs.find((tab) => tab.id === activeFilter)?.empty}</p>
        ) : null}
        {filteredItems.map(renderNotificationItem)}
      </div>
    </motion.aside>
  );
}

function MatchConsentOverlay({
  loading,
  onClose,
  onAccept,
  onDecline,
}: {
  loading: boolean;
  onClose: () => void;
  onAccept: () => void;
  onDecline: () => void;
}) {
  return (
    <OverlayLayer className="social-overlay" label="Dream match consent" onClose={onClose}>
      <div className="social-consent-card">
        <div className="social-consent-head overlay-panel-head">
          <div className="constellation-mark" aria-hidden="true">
            <Sparkles />
            <Star />
            <Sparkles />
          </div>
          <button className="icon-button" type="button" onClick={onClose} aria-label="Close dream match" data-overlay-focus>
            <CloseIcon />
          </button>
        </div>
        <h2>A dreamer found you.</h2>
        <p>Someone has been dreaming about similar things. Their identity and dreams remain hidden.</p>
        <p>Would you like to explore a possible connection?</p>
        <button className="social-primary" type="button" onClick={onAccept} disabled={loading}>
          {loading ? "Loading match..." : "Yes, I am curious"}
        </button>
        <div className="social-text-actions">
          <button type="button" onClick={onClose}>Not right now</button>
          <button type="button" onClick={onDecline}>Decline</button>
        </div>
        <small>Your identity stays hidden too. Nothing is shared unless both of you agree to each step.</small>
      </div>
    </OverlayLayer>
  );
}

function ShareDreamOverlay({
  dream,
  anonymous,
  state,
  error,
  onBack,
  onClose,
  onAnonymousChange,
  onShare,
}: {
  dream?: ShareableDream;
  anonymous: boolean;
  state: "idle" | "opening" | "ready" | "error";
  error: string;
  onBack: () => void;
  onClose: () => void;
  onAnonymousChange: (value: boolean) => void;
  onShare: () => void;
}) {
  const opening = state === "opening";

  return (
    <OverlayLayer className="social-overlay" label="Choose dream to share" onClose={onClose}>
      <div className="share-card">
        <div className="share-head overlay-panel-head">
          <button className="icon-button" type="button" onClick={onBack} aria-label="Back to match consent">
            <ArrowLeft />
          </button>
          <h2>Choose what to share</h2>
          <button className="icon-button" type="button" onClick={onClose} aria-label="Close sharing" data-overlay-focus>
            <CloseIcon />
          </button>
        </div>
        <p>The highest-scored matched dream is selected automatically so the wrong entry cannot be shared by mistake.</p>
        <article className="share-dream-card selected locked">
          <div className="match-score-row">
            <strong>{dream?.date || "Matched dream"}</strong>
            <span>{formatMatchScore(dream?.matchScore || 0)} match</span>
          </div>
          <p>{dream?.excerpt || "The matched dream preview will appear here."}</p>
          <small>Auto-selected by dream similarity score</small>
        </article>
        <div className="share-as">
          <span>Share as</span>
          <label>
            <input type="radio" checked={!anonymous} onChange={() => onAnonymousChange(false)} />
            Username
          </label>
          <label>
            <input type="radio" checked={anonymous} onChange={() => onAnonymousChange(true)} />
            Anonymous
          </label>
        </div>
        {error ? <p className="social-error">{error}</p> : null}
        <button className="social-primary" type="button" onClick={onShare} disabled={!dream || opening}>
          {opening ? "Opening..." : "Share this dream"}
        </button>
        <small>You can revoke access later from your Dream Circle.</small>
      </div>
    </OverlayLayer>
  );
}

function DreamCircleChat({
  circleId,
  currentUserId,
  minimized,
  sending,
  yourDream,
  theirDream,
  currentUserAnonymous,
  otherUserAnonymous,
  messages,
  draft,
  currentUserName,
  currentUserAvatar,
  currentUserInitials,
  otherUserName,
  otherUserAvatar,
  state,
  error,
  onBack,
  onMinimizedChange,
  onDraftChange,
  onSend,
}: {
  circleId: string | null;
  currentUserId: string;
  minimized: boolean;
  sending: boolean;
  yourDream?: ShareableDream;
  theirDream?: ShareableDream;
  currentUserAnonymous: boolean;
  otherUserAnonymous: boolean;
  messages: ChatMessage[];
  draft: string;
  currentUserName: string;
  currentUserAvatar: string;
  currentUserInitials: string;
  otherUserName: string;
  otherUserAvatar: string;
  state: "idle" | "opening" | "ready" | "error";
  error: string;
  onBack: () => void;
  onMinimizedChange: (minimized: boolean) => void;
  onDraftChange: (value: string) => void;
  onSend: () => void;
}) {
  const [dreamsOpen, setDreamsOpen] = useState(false);
  const panelRef = useRef<HTMLElement>(null);
  const minimizeRef = useRef<HTMLButtonElement>(null);
  const restoreRef = useRef<HTMLButtonElement>(null);
  const streamRef = useRef<HTMLDivElement>(null);
  const followsTailRef = useRef(true);
  const ready = Boolean(circleId && state === "ready");
  const { otherTyping, noteTyping, stopTyping } = useCircleTyping(ready && !minimized ? circleId : null, currentUserId);
  const otherName = otherUserAnonymous ? "Anonymous dreamer" : otherUserName;
  const lastMessageId = messages[messages.length - 1]?.id;

  useLayoutEffect(() => {
    const panel = panelRef.current;
    const viewport = window.visualViewport;
    if (!panel || !viewport) return;

    function syncViewport() {
      if (!panel || !viewport) return;
      if (viewport.scale === 1) {
        panel.style.setProperty("--chat-viewport-height", `${viewport.height}px`);
        panel.style.setProperty("--chat-viewport-top", `${viewport.offsetTop}px`);
      } else {
        panel.style.removeProperty("--chat-viewport-height");
        panel.style.removeProperty("--chat-viewport-top");
      }
    }
    syncViewport();
    viewport.addEventListener("resize", syncViewport);
    viewport.addEventListener("scroll", syncViewport);
    return () => {
      viewport.removeEventListener("resize", syncViewport);
      viewport.removeEventListener("scroll", syncViewport);
    };
  }, []);

  useEffect(() => {
    if (!minimized) return;
    const desktop = window.matchMedia("(min-width: 761px)");
    function restoreOnMobile() {
      if (!desktop.matches) onMinimizedChange(false);
    }
    restoreOnMobile();
    desktop.addEventListener("change", restoreOnMobile);
    return () => desktop.removeEventListener("change", restoreOnMobile);
  }, [minimized, onMinimizedChange]);

  useLayoutEffect(() => {
    const stream = streamRef.current;
    if (stream && followsTailRef.current && !minimized) stream.scrollTop = stream.scrollHeight;
  }, [lastMessageId, otherTyping, minimized, dreamsOpen]);

  function toggleMinimized(next: boolean) {
    if (next) stopTyping();
    onMinimizedChange(next);
    window.requestAnimationFrame(() => (next ? restoreRef.current : minimizeRef.current)?.focus());
  }

  function updateDraft(value: string) {
    onDraftChange(value);
    if (value.trim()) noteTyping();
    else stopTyping();
  }

  function closeChat() {
    stopTyping();
    onBack();
  }

  return (
    <motion.section
      ref={panelRef}
      className={minimized ? "circle-chat-shell chat-minimized" : "circle-chat-shell"}
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 12 }}
      aria-label="Dream Circle chat"
    >
      <div className="chat-launcher">
        <button ref={restoreRef} className="chat-launcher-open" type="button" onClick={() => toggleMinimized(false)} aria-label="Restore Dream Circle chat" aria-expanded={!minimized}>
          <MessageCircle size={18} />
          <span>{ready ? otherName : "Dream Circle"}</span>
          <ChevronDown size={16} aria-hidden="true" />
        </button>
        <button className="chat-launcher-close" type="button" onClick={closeChat} aria-label="Close Dream Circle chat" title="Close chat">
          <CloseIcon size={17} />
        </button>
      </div>
      <header className="circle-chat-head">
        <button type="button" onClick={closeChat} aria-label="Back to diary">
          <ArrowLeft />
        </button>
        <div>
          <h2>Dream Circle</h2>
          {ready ? <span>{otherName}</span> : null}
        </div>
        <button ref={minimizeRef} className="chat-minimize" type="button" onClick={() => toggleMinimized(true)} aria-label="Minimize chat" title="Minimize chat">
          <Minus />
        </button>
      </header>

      <section className="pinned-dreams" aria-label="Shared dreams" hidden={!ready}>
        <button className="pinned-toggle" type="button" aria-expanded={dreamsOpen} aria-controls="pinned-dream-list" onClick={() => setDreamsOpen((open) => !open)}>
          <span>Shared dreams</span>
          <small>{dreamsOpen ? "Hide dreams" : "Show dreams"}</small>
          <ChevronDown />
        </button>
        <div id="pinned-dream-list" className="pinned-grid" hidden={!dreamsOpen} tabIndex={0} role="region" aria-label="Shared dream entries">
          {ready ? <>
            <PinnedDreamCard label={currentUserAnonymous ? "Anonymous" : "Your dream"} dream={yourDream} />
            <PinnedDreamCard label={otherUserAnonymous ? "Anonymous dreamer" : "Other dreamer"} dream={theirDream} />
          </> : null}
        </div>
      </section>

      <div className="chat-stream" ref={streamRef} role="log" aria-label="Messages" onScroll={(event) => {
        const stream = event.currentTarget;
        followsTailRef.current = stream.scrollHeight - stream.scrollTop - stream.clientHeight < 64;
      }}>
        <span className="chat-day">Messages</span>
        {state === "opening" ? <p className="chat-empty">Opening Dream Circle...</p> : null}
        {error ? <p className="social-error" role="alert">{error}</p> : null}
        {messages.length === 0 && state !== "error" && state !== "opening" ? <p className="chat-empty">No messages yet.</p> : null}
        {messages.map((message) => {
          const sender = chatSenderFor(message.author, {
            currentUserAnonymous,
            otherUserAnonymous,
            currentUserName,
            currentUserAvatar,
            currentUserInitials,
            otherUserName,
            otherUserAvatar,
          });

          return (
            <div className={`chat-row ${message.author}`} key={message.id}>
              <div className="chat-sender">
                <span className="chat-avatar">
                  {sender.avatarUrl ? <img src={sender.avatarUrl} alt="" /> : sender.initials}
                </span>
                <strong>{sender.name}</strong>
              </div>
              <p>{message.body}</p>
              <small>{relativeTimeLabel(message.createdAt)}</small>
            </div>
          );
        })}
        {otherTyping ? (
          <div className="chat-row other typing-row" role="status">
            <span className="chat-sender">{otherName} is typing</span>
            <p className="typing-bubble" aria-hidden="true">
              <span />
              <span />
              <span />
            </p>
          </div>
        ) : null}
      </div>

      <form className="chat-composer" onSubmit={(event) => {
        event.preventDefault();
        if (!ready || sending || !draft.trim()) return;
        stopTyping();
        followsTailRef.current = true;
        onSend();
      }}>
        <div className="emoji-tray" aria-label="Dream emoji tray">
          {dreamChatEmojis.map((emoji) => (
            <button key={emoji} type="button" disabled={!ready} onClick={() => updateDraft(`${draft}${emoji}`)} aria-label={`Insert ${emoji}`}>
              {emoji}
            </button>
          ))}
        </div>
        <input
          value={draft}
          onChange={(event) => updateDraft(event.target.value)}
          onBlur={stopTyping}
          disabled={!ready}
          enterKeyHint="send"
          placeholder="Type a message..."
          aria-label="Type a message"
        />
        <button type="submit" disabled={!ready || sending || !draft.trim()} aria-label="Send message" title="Send message">
          <Send />
        </button>
      </form>
    </motion.section>
  );
}

function PinnedDreamCard({ label, dream }: { label: string; dream?: ShareableDream }) {
  const [expanded, setExpanded] = useState(false);
  const dreamText = dream?.content || "A private dream preview will appear here.";

  return (
    <article className={expanded ? "pinned-dream-card expanded" : "pinned-dream-card"}>
      <strong>
        <BookOpen size={15} />
        {label}
      </strong>
      <span>{dream?.date || "Today"}</span>
      <p>{expanded ? dreamText : dream?.excerpt || dreamText}</p>
      <button type="button" aria-expanded={expanded} onClick={() => setExpanded((open) => !open)}>
        {expanded ? "Show less" : "Read full"}
      </button>
    </article>
  );
}

function chatSenderFor(
  author: ChatMessage["author"],
  context: {
    currentUserAnonymous: boolean;
    otherUserAnonymous: boolean;
    currentUserName: string;
    currentUserAvatar: string;
    currentUserInitials: string;
    otherUserName: string;
    otherUserAvatar: string;
  },
) {
  if (author === "you") {
    return {
      name: context.currentUserAnonymous ? "Anonymous" : context.currentUserName,
      avatarUrl: context.currentUserAnonymous ? "" : context.currentUserAvatar,
      initials: context.currentUserAnonymous ? "AN" : context.currentUserInitials,
    };
  }

  if (author === "other") {
    return {
      name: context.otherUserAnonymous ? "Anonymous" : context.otherUserName,
      avatarUrl: context.otherUserAnonymous ? "" : context.otherUserAvatar,
      initials: context.otherUserAnonymous ? "AN" : initialsForName(context.otherUserName, "MD"),
    };
  }

  return {
    name: "Dream Circle",
    avatarUrl: "",
    initials: "DC",
  };
}

function notificationFromDb(item: DbNotification): AppNotification {
  return {
    id: item.id,
    type: item.type,
    title: item.title,
    body: item.body || "",
    time: relativeTimeLabel(item.created_at),
    createdAt: item.created_at,
    unreadCount: item.unread_count ?? (item.is_read ? 0 : 1),
    unreadMatchIds: item.unread_match_ids ?? [],
    relatedMatchId: item.related_match_id,
    relatedEntryId: item.related_entry_id,
  };
}

function relativeTimeLabel(value: string) {
  const createdAt = new Date(value).getTime();
  const diffMs = Date.now() - createdAt;
  if (!Number.isFinite(diffMs) || diffMs < 0) return editedDateTime(value, false);
  const minute = 60 * 1000;
  const hour = 60 * minute;
  const day = 24 * hour;
  if (diffMs < minute) return "Now";
  if (diffMs < hour) return `${Math.floor(diffMs / minute)} min ago`;
  if (diffMs < day) return `${Math.floor(diffMs / hour)} hr ago`;
  if (diffMs < 2 * day) return "Yesterday";
  if (diffMs < 7 * day) return `${Math.floor(diffMs / day)} days ago`;
  return editedDateTime(value, false);
}

function notificationIcon(type: AppNotification["type"]) {
  if (type === "dream_match") return <Sparkles />;
  if (type === "reflection_ready") return <Star />;
  if (type === "memory_image") return <Image />;
  if (type === "accepted_share" || type === "like" || type === "entry_liked" || type === "dream_like") return <Heart />;
  if (type === "message") return <MessageCircle />;
  return <Info />;
}

function matchBadgeLabel(body: string) {
  const normalized = body.toLowerCase();
  if (normalized.includes("same dreamscape")) return "Strong match";
  if (normalized.includes("dreaming in parallel")) return "Close match";
  if (normalized.includes("faint echo")) return "Soft match";
  return "Match";
}

function matchPreviewSummary(body: string) {
  const normalized = body.toLowerCase();
  if (normalized.includes("same dreamscape")) return "A recent dream of yours carries a strong shared atmosphere with another dreamer.";
  if (normalized.includes("dreaming in parallel")) return "A recent dream of yours is moving in parallel with another dreamer's symbols and feeling.";
  if (normalized.includes("faint echo")) return "A recent dream of yours is sending a softer echo that may still be meaningful.";
  return "One of your recent dreams is resonating with another dreamer.";
}

type ProfileForm = {
  username: string;
  display_name: string;
  bio: string;
  instagram_handle: string;
  tiktok_handle: string;
  website_url: string;
  matching_enabled: boolean;
};

type PasswordForm = {
  password: string;
  confirmPassword: string;
};

type ProfileSaveSection = "profile" | "privacy";
const profileSections = [
  { id: "profile", label: "Profile" },
  { id: "privacy", label: "Privacy" },
  { id: "account", label: "Account" },
] as const;

function ProfilePanel({
  user,
  profile,
  form,
  state,
  saveSection,
  error,
  avatarState,
  avatarError,
  passwordForm,
  passwordState,
  passwordError,
  onChange,
  onSave,
  onAvatarUpload,
  onPasswordChange,
  onPasswordSave,
  onClose,
  onSignOut,
}: {
  user: User;
  profile: UserProfile | null;
  form: ProfileForm;
  state: "idle" | "loading" | "saving" | "error";
  saveSection: ProfileSaveSection | null;
  error: string;
  avatarState: "idle" | "uploading" | "error";
  avatarError: string;
  passwordForm: PasswordForm;
  passwordState: "idle" | "saving" | "saved" | "error";
  passwordError: string;
  onChange: (form: ProfileForm) => void;
  onSave: (section: ProfileSaveSection) => void;
  onAvatarUpload: (file: File) => void;
  onPasswordChange: (form: PasswordForm) => void;
  onPasswordSave: () => void;
  onClose: () => void;
  onSignOut: () => void;
}) {
  const [section, setSection] = useState<(typeof profileSections)[number]["id"]>("profile");
  const avatarUrl = profileAvatar(user, profile);
  const initials = profileInitials(user, form);
  const settingsBusy = state === "loading" || state === "saving" || avatarState === "uploading";
  const status = state === "loading" ? "Loading settings..." : state === "saving" ? "Saving..." : "";

  function update<K extends keyof ProfileForm>(key: K, value: ProfileForm[K]) {
    onChange({ ...form, [key]: value });
  }

  function updatePassword<K extends keyof PasswordForm>(key: K, value: PasswordForm[K]) {
    onPasswordChange({ ...passwordForm, [key]: value });
  }

  return (
    <motion.section
      className="profile-panel"
      initial={{ opacity: 0, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -10 }}
      transition={{ duration: 0.22 }}
    >
      <div className="profile-head overlay-panel-head">
        <h2>Profile settings</h2>
        <button className="profile-close" type="button" onClick={onClose} aria-label="Close profile" data-overlay-focus>
          <CloseIcon size={17} />
        </button>
      </div>
      <div className="profile-sections" role="group" aria-label="Settings sections">
        {profileSections.map(({ id, label }) => (
          <button key={id} type="button" aria-pressed={section === id} onClick={() => setSection(id)}>{label}</button>
        ))}
      </div>

      {section === "account" ? (
        <div className="profile-section">
          <div className="account-email">
            <strong>Signed in as</strong>
            <p>{user.email || "Google account"}</p>
          </div>
          <form className="account-security" onSubmit={(event) => {
            event.preventDefault();
            onPasswordSave();
          }}>
            <div>
              <h3>Account password</h3>
              <p>Set a password to sign in with your email or username.</p>
            </div>
            <fieldset className="profile-grid" disabled={passwordState === "saving"}>
              <label className="profile-field">
                <span>New password</span>
                <input
                  value={passwordForm.password}
                  onChange={(event) => updatePassword("password", event.target.value)}
                  type="password"
                  placeholder="At least 8 characters"
                  autoComplete="new-password"
                  minLength={8}
                  required
                />
              </label>
              <label className="profile-field">
                <span>Confirm password</span>
                <input
                  value={passwordForm.confirmPassword}
                  onChange={(event) => updatePassword("confirmPassword", event.target.value)}
                  type="password"
                  autoComplete="new-password"
                  required
                />
              </label>
            </fieldset>
            {passwordState === "error" ? <p className="profile-error" role="alert">{passwordError}</p> : null}
            {passwordState === "saved" ? <p className="profile-success" role="status">Password updated.</p> : null}
            <button className="profile-save-button" type="submit" disabled={passwordState === "saving"}>
              {passwordState === "saving" ? "Updating..." : "Set password"}
            </button>
          </form>
          <button className="profile-signout-button" type="button" onClick={onSignOut} disabled={passwordState === "saving"}>
            <LogOut size={16} />
            Sign out
          </button>
        </div>
      ) : (
        <form className="profile-section" key={section} onSubmit={(event) => {
          event.preventDefault();
          onSave(section);
        }}>
          {section === "profile" ? (
            <>
              <div className="profile-photo">
                <div className="profile-avatar" aria-hidden="true">
                  {avatarUrl ? <img src={avatarUrl} alt="" /> : <span>{initials}</span>}
                </div>
                <label className="avatar-upload-button" data-disabled={settingsBusy}>
                  <Camera size={16} aria-hidden="true" />
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    disabled={settingsBusy}
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      event.target.value = "";
                      if (file) onAvatarUpload(file);
                    }}
                  />
                  {avatarState === "uploading" ? "Uploading photo..." : "Change photo"}
                </label>
              </div>
              {avatarState === "error" ? <p className="profile-error" role="alert">{avatarError}</p> : null}
              <fieldset className="profile-grid" disabled={settingsBusy}>
                <label className="profile-field">
                  <span>Username</span>
                  <div className="profile-input">
                    <AtSign size={16} />
                    <input
                      value={form.username}
                      onChange={(event) => update("username", event.target.value)}
                      placeholder="moonwatcher"
                      autoComplete="username"
                    />
                  </div>
                  <small>Use 3-24 letters, numbers, or underscores.</small>
                </label>

                <label className="profile-field">
                  <span>Display name</span>
                  <input
                    value={form.display_name}
                    onChange={(event) => update("display_name", event.target.value)}
                    autoComplete="nickname"
                    maxLength={60}
                  />
                </label>

                <label className="profile-field full">
                  <span>Bio</span>
                  <textarea
                    value={form.bio}
                    onChange={(event) => update("bio", event.target.value)}
                    maxLength={180}
                  />
                </label>

                <label className="profile-field">
                  <span>Instagram</span>
                  <input
                    value={form.instagram_handle}
                    onChange={(event) => update("instagram_handle", event.target.value)}
                    placeholder="@handle"
                  />
                </label>

                <label className="profile-field">
                  <span>TikTok</span>
                  <input
                    value={form.tiktok_handle}
                    onChange={(event) => update("tiktok_handle", event.target.value)}
                    placeholder="@handle"
                  />
                </label>

                <label className="profile-field full">
                  <span>Website</span>
                  <div className="profile-input">
                    <LinkIcon size={16} />
                    <input value={form.website_url} onChange={(event) => update("website_url", event.target.value)} placeholder="https://..." />
                  </div>
                </label>
              </fieldset>
            </>
          ) : (
            <label className="profile-toggle">
              <span>
                <strong>Dream matching</strong>
                <small id="dream-matching-description">Use eligible dreams to suggest connections with other dreamers.</small>
              </span>
              <input type="checkbox" aria-label="Dream matching" aria-describedby="dream-matching-description"
                checked={form.matching_enabled} disabled={settingsBusy}
                onChange={(event) => update("matching_enabled", event.target.checked)} />
            </label>
          )}
          {error && (!saveSection || section === saveSection) ? <p className="profile-error" role="alert">{error}</p> : null}
          <div className="profile-actions">
            <small role="status">{status || (profile?.updated_at ? `Last saved ${editedDateTime(profile.updated_at, false)}` : "")}</small>
            <button className="profile-save-button" type="submit" disabled={settingsBusy}>
              <Check size={16} aria-hidden="true" />
              {section === "profile" ? "Save profile" : "Save privacy"}
            </button>
          </div>
        </form>
      )}
    </motion.section>
  );
}

function ReflectionPanel({
  insight,
  state,
  error,
  onReflect,
}: {
  insight: EntryInsight;
  state: "idle" | "reflecting" | "error";
  error: string;
  onReflect: () => void;
}) {
  if (!insight.reflection && !insight.mood && insight.themes.length === 0 && insight.cards.length === 0) {
    return (
      <section className="reflection reflection-empty">
        <div className="reflection-header">
          <h2>Reflection</h2>
          <button type="button" onClick={onReflect} disabled={state === "reflecting"}>
            {state === "reflecting" ? "Reflecting..." : "Reflect now"}
          </button>
        </div>
        <p>Write a little more and a reflection will settle here.</p>
        {state === "error" ? <p className="image-error">{error}</p> : null}
      </section>
    );
  }

  return (
    <section className="reflection">
      <div className="reflection-header">
        <h2>Reflection</h2>
        <button type="button" onClick={onReflect} disabled={state === "reflecting"}>
          {state === "reflecting" ? "Reflecting..." : "Reflect now"}
        </button>
      </div>
      {insight.reflection ? <p>{insight.reflection}</p> : null}
      {insight.cards.length ? (
        <div className="insight-grid">
          {insight.cards.map((card) => (
            <InsightCardView key={card.title} card={card} />
          ))}
        </div>
      ) : null}
      <div className="chips">
        {insight.mood ? <span>{insight.mood}</span> : null}
        {insight.themes.map((theme) => (
          <span key={theme}>{theme}</span>
        ))}
      </div>
      {state === "error" ? <p className="image-error">{error}</p> : null}
    </section>
  );
}

function InsightCardView({ card }: { card: InsightCard }) {
  return (
    <article className="insight-card">
      <h3>{card.title}</h3>
      <p>{card.body}</p>
      {card.items?.length ? (
        <ul>
          {card.items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      ) : null}
    </article>
  );
}

function PeriodCard({ icon, title, body }: { icon: JSX.Element; title: string; body: string }) {
  return (
    <article className="period-card">
      {icon}
      <h2>{title}</h2>
      <p>{body}</p>
    </article>
  );
}

function RangeInsightPanel({
  filter,
  entryCount,
  insight,
  state,
  error,
  onReflect,
}: {
  filter: EntryFilter;
  entryCount: number;
  insight: EntryInsight;
  state: "idle" | "reflecting" | "error";
  error: string;
  onReflect: () => void;
}) {
  const hasReading = Boolean(insight.reflection || insight.summary || insight.cards.length || insight.themes.length || insight.mood);

  return (
    <section className="command-panel" aria-label="AI range insights">
      <div className="command-panel-head">
        <div>
          <h3>{rangeLabel(filter)} Reading</h3>
          <span>{entryCount} dream{entryCount === 1 ? "" : "s"} selected</span>
        </div>
        <button type="button" onClick={onReflect} disabled={state === "reflecting" || entryCount === 0}>
          <Sparkles size={14} />
          <span>{state === "reflecting" ? "Reading" : "Read Range"}</span>
        </button>
      </div>
      {hasReading ? (
        <>
          {insight.summary ? <p className="command-reading">{insight.summary}</p> : null}
          {insight.reflection ? <p className="command-reading">{insight.reflection}</p> : null}
          {insight.cards.length ? (
            <div className="command-card-list">
              {insight.cards.map((card) => (
                <InsightCardView key={card.title} card={card} />
              ))}
            </div>
          ) : null}
          {insight.mood || insight.themes.length ? (
            <div className="chips compact">
              {insight.mood ? <span>{insight.mood}</span> : null}
              {insight.themes.map((theme) => (
                <span key={theme}>{theme}</span>
              ))}
            </div>
          ) : null}
        </>
      ) : entryCount === 0 ? <p className="timeline-empty">No written entries in this range.</p> : null}
      {state === "error" ? <p className="image-error">{error}</p> : null}
    </section>
  );
}

const analyticsDate = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
const chartDate = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", weekday: "short" });
const analyticsNumber = new Intl.NumberFormat();

function formatAnalyticsDate(date: string, formatter = analyticsDate) {
  return formatter.format(new Date(`${date}T12:00:00`));
}

function RangeAnalyticsPanel({ analytics }: { analytics: RangeAnalytics }) {
  const cards = [
    { label: "Entries", value: analytics.entries },
    { label: "Writing days", value: analytics.activeDays },
    { label: "Words", value: analytics.totalWords },
    { label: "Words per entry", value: analytics.averageWords },
  ];
  const { activity, topThemes, topMoods } = analytics;
  const firstDay = activity[0].date;
  const lastDay = activity[activity.length - 1].date;
  const range = firstDay === lastDay ? formatAnalyticsDate(firstDay)
    : `${formatAnalyticsDate(firstDay)} to ${formatAnalyticsDate(lastDay)}`;
  const maxPerDay = Math.max(1, ...activity.map((day) => day.count));

  return (
    <section className="command-panel analytics-panel" aria-label="Range analytics">
      <div className="command-panel-head">
        <div>
          <h3>Writing activity</h3>
          <span>{range}</span>
        </div>
      </div>

      {analytics.entries ? (
        <>
          <dl className="analytics-grid">
            {cards.map(({ label, value }) => (
              <div className="analytics-card" key={label}>
                <dt>{label}</dt>
                <dd>{analyticsNumber.format(value)}</dd>
              </div>
            ))}
          </dl>
          {activity.length > 1 ? (
            <figure className="analytics-activity">
              <figcaption>Entries by day</figcaption>
              <ol className="analytics-bars" style={{ "--activity-columns": activity.length } as CSSProperties}>
                {activity.map((day) => {
                  const label = `${formatAnalyticsDate(day.date, chartDate)}: ${day.count} ${day.count === 1 ? "entry" : "entries"}`;
                  return <li key={day.date} aria-label={label} title={label}>
                    <span className={day.count ? "written" : ""} style={{ height: `${day.count / maxPerDay * 100}%` }} />
                  </li>;
                })}
              </ol>
              <div className="analytics-axis" aria-hidden="true">
                <span>{formatAnalyticsDate(firstDay)}</span>
                <span>{formatAnalyticsDate(lastDay)}</span>
              </div>
            </figure>
          ) : null}

          <div className="analytics-patterns">
            <AnalyticsTags title="Top themes" items={topThemes} empty="No themes saved in this range." />
            <AnalyticsTags title="Moods" items={topMoods} empty="No moods saved in this range." />
          </div>
        </>
      ) : <p className="timeline-empty">No written entries in this range.</p>}
    </section>
  );
}

function AnalyticsTags({ title, items, empty }: { title: string; items: RangeAnalytics["topThemes"]; empty: string }) {
  return (
    <section className="analytics-tags">
      <h4>{title}</h4>
      {items.length ? (
        <dl>
          {items.map(({ label, count }) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{count} {count === 1 ? "entry" : "entries"}</dd>
            </div>
          ))}
        </dl>
      ) : <p>{empty}</p>}
    </section>
  );
}

function EntryFilterTabs({ value, onChange }: { value: EntryFilter; onChange: (value: EntryFilter) => void }) {
  return (
    <div className="entry-filter" role="group" aria-label="Filter entries">
      {(["daily", "weekly", "monthly"] as EntryFilter[]).map((filter) => (
        <button className={value === filter ? "active" : ""} key={filter} type="button" aria-pressed={value === filter} onClick={() => onChange(filter)}>
          {filter}
        </button>
      ))}
    </div>
  );
}


function buildStoredInsightCards(entry: JournalEntry): InsightCard[] {
  const cards: InsightCard[] = [];
  if (entry.summary) cards.push({ title: "Entry Summary", body: entry.summary });
  if (entry.reflection) cards.push({ title: "Reflection", body: entry.reflection });
  if (entry.mood) cards.push({ title: "Emotional Tone", body: entry.mood });
  if (entry.themes?.length) cards.push({ title: "Themes", body: "Recurring patterns noticed in this entry.", items: entry.themes });
  return cards;
}

async function analyzeEntry(content: string) {
  try {
    const response = await fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ content }),
    });
    if (!response.ok) return null;
    return (await response.json()) as EntryInsight;
  } catch {
    return null;
  }
}

async function readJsonResponse<T>(response: Response): Promise<T> {
  const text = await response.text();
  try {
    return (text ? JSON.parse(text) : {}) as T;
  } catch {
    throw new Error(text.trim() || "Server returned an invalid response.");
  }
}

function buildPeriodReflection(entries: JournalEntry[], period: "week" | "month") {
  const written = entries.filter((item) => item.content.trim().length > 0);
  if (!written.length) return "";
  const moods = written.map((item) => item.mood).filter(Boolean);
  const themes = written.flatMap((item) => item.themes || []);
  const topThemes = countTop(themes).slice(0, 3).join(", ");
  const topMood = countTop(moods as string[])[0];
  const daysText = period === "week" ? `${written.length} day${written.length === 1 ? "" : "s"}` : `${written.length} entries`;
  return `You wrote on ${daysText}. ${topThemes ? `Common themes: ${topThemes}. ` : ""}${topMood ? `Overall mood: ${topMood}.` : ""}`;
}

function buildRangeInsightPrompt(entries: RangeEntry[], filter: EntryFilter) {
  const written = entries
    .filter((item) => item.content.trim().length > 0)
    .sort((a, b) => a.entry_date.localeCompare(b.entry_date) || (a.entry_index || 0) - (b.entry_index || 0));

  if (!written.length) return "";

  const sections = written
    .map((item) => {
      const savedSignals = [
        item.summary ? `Saved summary: ${item.summary}` : "",
        item.mood ? `Saved mood: ${item.mood}` : "",
        item.themes?.length ? `Saved themes: ${item.themes.join(", ")}` : "",
      ]
        .filter(Boolean)
        .join("\n");
      return `Date: ${longDate(item.entry_date)}\n${savedSignals ? `${savedSignals}\n` : ""}Dream text:\n${item.content.trim()}`;
    })
    .join("\n\n---\n\n");

  return [
    `Selected range: ${rangeLabel(filter)}.`,
    "Read these dreams together. Look for recurring symbols, emotional weather, unresolved questions, contrasts, and a gentle interpretation of what the selected range may be circling around.",
    "Return a concise reading that works across the whole range, not a single-entry summary.",
    "",
    sections,
  ].join("\n");
}


function rangeLabel(filter: EntryFilter) {
  if (filter === "daily") return "Daily";
  if (filter === "weekly") return "Weekly";
  return "Monthly";
}

function wordCount(value: string) {
  return value.trim().split(/\s+/).filter(Boolean).length;
}


function countTop(values: string[]) {
  const counts = values.reduce<Record<string, number>>((acc, value) => {
    acc[value] = (acc[value] || 0) + 1;
    return acc;
  }, {});
  return Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .map(([value]) => value);
}

function imageExtension(imageUrl: string) {
  const match = imageUrl.match(/^data:([^;,]+)/);
  const mimeType = match?.[1] || "";
  if (mimeType.includes("svg")) return "svg";
  if (mimeType.includes("jpeg") || mimeType.includes("jpg")) return "jpg";
  if (mimeType.includes("webp")) return "webp";
  return "png";
}

function entryExcerpt(value: string) {
  const normalized = value.trim().replace(/\s+/g, " ");
  if (!normalized) return "";
  return normalized.length > 116 ? `${normalized.slice(0, 113)}...` : normalized;
}

function formatMatchScore(score: number) {
  return `${Math.round(score * 100)}%`;
}

function localPreviewInsight(content: string): EntryInsight {
  const lower = content.toLowerCase();
  const mood = lower.match(/\b(anxious|worried|heavy|tired)\b/) ? "Anxious" : lower.match(/\b(excited|hopeful|happy|alive)\b/) ? "Hopeful" : "Reflective";
  const themes = [
    lower.includes("create") || lower.includes("art") ? "Creativity" : "",
    lower.includes("work") || lower.includes("business") ? "Business" : "",
    lower.includes("family") || lower.includes("friend") ? "Relationships" : "",
    lower.includes("dream") ? "Dreams" : "",
    lower.includes("grow") || lower.includes("learn") ? "Growth" : "",
  ].filter(Boolean);

  return {
    summary: content.trim().split(/[.!?]/)[0].slice(0, 160),
    reflection: `You seem to be carrying a ${mood.toLowerCase()} energy through this entry.`,
    mood,
    themes: themes.length ? themes : ["Reflection"],
    isDreamLike: /\b(dream|surreal|imagined|floating|vision)\b/i.test(content),
    imagePrompt: "",
    cards: [
      {
        title: "Entry Summary",
        body: content.trim().split(/[.!?]/)[0].slice(0, 160) || "This page is ready for a private reflection.",
      },
      {
        title: "Emotional Tone",
        body: `The entry carries a ${mood.toLowerCase()} tone${themes.length ? ` around ${themes.slice(0, 3).join(", ")}` : ""}.`,
      },
    ],
  };
}

function profileFormFromUser(user: User, profile?: UserProfile | null): ProfileForm {
  const metadata = user.user_metadata as Record<string, unknown>;
  const extraLinks = profile?.extra_links || {};
  return {
    username: profile?.username || asString(metadata.username) || "",
    display_name:
      profile?.display_name ||
      asString(metadata.display_name) ||
      asString(metadata.full_name) ||
      asString(metadata.name) ||
      user.email?.split("@")[0] ||
      "",
    bio: profile?.bio || asString(metadata.bio) || "",
    instagram_handle: displayHandle(profile?.instagram_handle || ""),
    tiktok_handle: displayHandle(profile?.tiktok_handle || ""),
    website_url: asString(extraLinks.website),
    matching_enabled: profile?.matching_enabled ?? true,
  };
}

function normalizeProfileForm(form: ProfileForm): ProfileForm {
  return {
    username: form.username.trim().toLowerCase(),
    display_name: form.display_name.trim(),
    bio: form.bio.trim(),
    instagram_handle: form.instagram_handle.trim(),
    tiktok_handle: form.tiktok_handle.trim(),
    website_url: form.website_url.trim(),
    matching_enabled: form.matching_enabled,
  };
}

function validateProfileForm(form: ProfileForm) {
  if (form.username && !/^[a-z0-9_]{3,24}$/.test(form.username)) {
    return "Username can only use 3-24 lowercase letters, numbers, or underscores.";
  }
  if (form.bio.length > 180) return "Bio must be 180 characters or less.";
  const instagramError = validateSocialHandle("Instagram", form.instagram_handle);
  if (instagramError) return instagramError;
  const tiktokError = validateSocialHandle("TikTok", form.tiktok_handle);
  if (tiktokError) return tiktokError;
  if (form.website_url && !isHttpUrl(form.website_url)) return "Website must start with http:// or https://.";
  return "";
}

function validateSocialHandle(label: string, value: string) {
  if (!value) return "";
  const handle = stripHandlePrefix(value);
  if (/^[a-zA-Z0-9._]{1,30}$/.test(handle)) return "";
  return `${label} must be a handle without spaces.`;
}

function isHttpUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function nullableProfileValue(value: string) {
  return value.trim() || null;
}

function stripHandlePrefix(value: string) {
  return value.trim().replace(/^@+/, "");
}

function displayHandle(value: string) {
  const handle = stripHandlePrefix(value);
  return handle ? `@${handle}` : "";
}

function buildExtraLinks(form: ProfileForm) {
  return form.website_url ? { website: form.website_url } : {};
}

function initialsForName(value: string, fallback: string) {
  const initials = value
    .replace(/@.*/, "")
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
  return initials || fallback;
}

function profileInitials(user: User, form: ProfileForm) {
  const source = form.display_name || form.username || user.email || "MD";
  return initialsForName(source, "MD");
}

function avatarFileExtension(file: File) {
  const fromName = file.name.split(".").pop()?.toLowerCase();
  if (fromName && ["png", "jpg", "jpeg", "webp", "gif"].includes(fromName)) return fromName === "jpeg" ? "jpg" : fromName;
  if (file.type.includes("png")) return "png";
  if (file.type.includes("webp")) return "webp";
  if (file.type.includes("gif")) return "gif";
  return "jpg";
}

function profileAvatar(user: User, profile?: UserProfile | null) {
  if (profile?.avatar_url) return profile.avatar_url;
  const metadata = user.user_metadata as Record<string, unknown>;
  return asString(metadata.avatar_url) || asString(metadata.picture);
}

function asString(value: unknown) {
  return typeof value === "string" ? value : "";
}

function profileIssue(message: string) {
  const normalized = message.toLowerCase();
  if (normalized.includes("relation") || normalized.includes("does not exist") || normalized.includes("schema cache")) {
    return "Run the latest supabase/schema.sql in Supabase SQL Editor to enable profile editing.";
  }
  if (normalized.includes("duplicate") || normalized.includes("profiles_username_lower_unique")) {
    return "That username is already taken.";
  }
  if (normalized.includes("row-level security") || normalized.includes("permission") || normalized.includes("policy")) {
    return "Supabase blocked the profile update. Re-run the profile RLS policies and make sure you are signed in.";
  }
  return message || "Profile could not be saved.";
}

function profileErrorMessage(error: unknown, fallback = "Profile could not be saved.") {
  return error && typeof error === "object" && "message" in error
    ? asString(error.message) || fallback
    : fallback;
}

function databaseIssue(message: string): AppIssue {
  const normalized = message.toLowerCase();
  if (normalized.includes("entry_index") || normalized.includes("schema cache")) {
    return {
      title: "Database schema needs updating",
      detail: "Run the latest supabase/schema.sql in Supabase SQL Editor. It adds entry numbers so multiple entries can exist on the same date.",
    };
  }

  if (normalized.includes("relation") || normalized.includes("does not exist")) {
    return {
      title: "Database tables are missing",
      detail: "Run supabase/schema.sql in the Supabase SQL editor. Until those tables exist, entries cannot save and the menu will stay empty.",
    };
  }

  if (normalized.includes("row-level security") || normalized.includes("permission") || normalized.includes("policy")) {
    return {
      title: "Database policy blocked saving",
      detail: "Supabase rejected the journal entry. Re-run the RLS policies in supabase/schema.sql and make sure you are signed in.",
    };
  }

  return {
    title: "Saving is blocked",
    detail: message || "Supabase returned an error while opening or saving today's entry.",
  };
}

function entryTitle(entry: JournalEntry) {
  if (entry.summary) return entry.summary.split(/[.!?]/)[0].slice(0, 42) || "Dream note";
  const content = entry.content.trim();
  if (!content) return "Untitled dream";
  return content.split(/[.!?]/)[0].slice(0, 42) || "Dream note";
}

function editedDateTime(value: string, includeSeconds: boolean) {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: includeSeconds ? "2-digit" : undefined,
  }).format(new Date(value));
}

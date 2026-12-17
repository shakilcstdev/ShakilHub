import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  View, Text, TextInput, TouchableOpacity, ScrollView, StyleSheet, StatusBar,
  ActivityIndicator, Alert, Platform, Image, KeyboardAvoidingView, Pressable, Linking,
  RefreshControl, useWindowDimensions,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";
import { useVideoPlayer, VideoView } from "expo-video";
import {
  useAudioRecorder, useAudioPlayer, useAudioPlayerStatus,
  RecordingPresets, AudioModule, setAudioModeAsync,
} from "expo-audio";
import { Ionicons } from "@expo/vector-icons";
import { supabase } from "./supabase";

const BLUE = "#1877F2";
const BUCKET = "post-images";
const LOGO = require("./assets/logo.png"); // ShakilHub wordmark (900x238)
const GIPHY_KEY = process.env.EXPO_PUBLIC_GIPHY_KEY || "";
const MAX_VIDEO_MB = 50;
const STORY_MS = 6000;
// WebRTC servers for calls. STUN works on most networks; add a TURN server (free tier at metered.ca etc.)
// through EXPO_PUBLIC_TURN_URL / EXPO_PUBLIC_TURN_USER / EXPO_PUBLIC_TURN_PASS for strict mobile networks.
const ICE_SERVERS = [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] }];
if (process.env.EXPO_PUBLIC_TURN_URL) {
  ICE_SERVERS.push({
    urls: process.env.EXPO_PUBLIC_TURN_URL.split(","),
    username: process.env.EXPO_PUBLIC_TURN_USER,
    credential: process.env.EXPO_PUBLIC_TURN_PASS,
  });
}
const PRIVACY = {
  public: { icon: "earth", label: "Public" },
  followers: { icon: "people", label: "Followers" },
  me: { icon: "lock-closed", label: "Only me" },
};
const PRIVACY_ORDER = ["public", "followers", "me"];
const REPORT_REASONS = ["Spam", "Harassment / Bullying", "Nudity", "False information", "Violence", "Other"];
const escapeRe = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const CHAT_EMOJIS = ["😀","😂","😍","🥰","😘","😎","🤔","😢","😭","😡","👍","👎","🙏","❤️","🔥","🎉","💯","😴","🤝","👏","😅","🤗","😇","🥳"];
const STICKERS = ["😂","😍","🥳","😎","😭","😡","🤯","🥰","🙏","💪","🔥","🎉","❤️","👍","🤝","😴","🤣","😘","🤩","😱"];
const MSG_REACTIONS = ["👍", "❤️", "😆", "😮", "😢", "😡"];
const EDIT_WINDOW_MS = 5 * 60 * 1000; // messages can be edited for 5 minutes
const STORY_BGS = ["#1877F2", "#8E44AD", "#E41E3F", "#F5A623", "#00A5A5", "#2E7D32", "#222B45"];
const MEDIA_MAX_HEIGHT = 600;

const REACTIONS = [
  { key: "like", emoji: "👍", label: "Like", color: BLUE },
  { key: "love", emoji: "❤️", label: "Love", color: "#F33E58" },
  { key: "haha", emoji: "😆", label: "Haha", color: "#F7B125" },
  { key: "wow", emoji: "😮", label: "Wow", color: "#F7B125" },
  { key: "sad", emoji: "😢", label: "Sad", color: "#F7B125" },
  { key: "angry", emoji: "😡", label: "Angry", color: "#E9710F" },
];

const TABS = [
  { key: "home", icon: "home", off: "home-outline" },
  { key: "friends", icon: "people", off: "people-outline" },
  { key: "video", icon: "play-circle", off: "play-circle-outline" },
  { key: "notifications", icon: "notifications", off: "notifications-outline" },
  { key: "menu", icon: "menu", off: "menu" },
];

const FEELINGS = [
  ["😊", "Happy"], ["😍", "Loved"], ["🥳", "Celebrating"], ["🤩", "Excited"], ["😎", "Cool"], ["🙏", "Blessed"],
  ["😇", "Grateful"], ["🤔", "Thoughtful"], ["😢", "Sad"], ["😡", "Angry"], ["😴", "Tired"], ["🤒", "Sick"],
];
const postImgsOf = (p) => (p && p.image_urls && p.image_urls.length ? p.image_urls : p && p.image_url ? [p.image_url] : []);

const AVATAR_COLORS = ["#1877F2", "#42B72A", "#F5A623", "#E41E3F", "#8E44AD", "#00A5A5"];

// LOGIN WITH EMAIL OR MOBILE NUMBER
// a mobile number is turned into a hidden email like 8801XXXXXXXXX@phone.shakilhub.app
const toLoginEmail = (input) => {
  const v = (input || "").trim().toLowerCase();
  if (!v) return null;
  if (v.includes("@")) return { email: v, phone: null };
  let d = v.replace(/[^\d]/g, "");
  if (d.length < 10 || d.length > 15) return null;
  if (d.length === 11 && d.startsWith("01")) d = "88" + d;
  else if (d.length === 10 && d.startsWith("1")) d = "880" + d;
  return { email: d + "@phone.shakilhub.app", phone: "+" + d };
};

// PERSONAL DETAILS
const DETAIL_FIELDS = [
  { key: "lives_in", prefix: "Lives in ", label: "Lives in", icon: "location-outline", ph: "Madhabpur, Sylhet, Bangladesh" },
  { key: "hometown", prefix: "From ", label: "From", icon: "home-outline", ph: "Habiganj" },
  { key: "birthday", prefix: "", label: "Birthday", icon: "gift-outline", ph: "12 December 2005" },
  { key: "birth_date", prefix: "Born on ", label: "Birth date (YYYY-MM-DD, বন্ধুরা জন্মদিনে রিমাইন্ডার পাবে)", icon: "calendar-outline", ph: "2005-12-12" },
  { key: "relationship", prefix: "Relationship: ", label: "Relationship", icon: "heart-outline", ph: "Single / In a relationship / Married" },
  { key: "work", prefix: "", label: "Work", icon: "briefcase-outline", ph: "Software engineer at ..." },
  { key: "education", prefix: "", label: "Education", icon: "school-outline", ph: "Habiganj Polytechnic Institute" },
];
const CONTACT_FIELDS = [
  { key: "instagram", label: "Instagram", icon: "logo-instagram", ph: "username" },
  { key: "tiktok", label: "TikTok", icon: "logo-tiktok", ph: "username" },
  { key: "youtube", label: "YouTube", icon: "logo-youtube", ph: "@channel" },
  { key: "linkedin", label: "LinkedIn", icon: "logo-linkedin", ph: "username বা পুরো লিংক" },
  { key: "github", label: "GitHub", icon: "logo-github", ph: "username" },
];
const linkFor = (key, v) => {
  if (/^https?:\/\//i.test(v)) return v;
  const h = v.replace(/^@/, "").trim();
  const map = {
    instagram: "https://instagram.com/" + h,
    tiktok: "https://www.tiktok.com/@" + h,
    youtube: "https://youtube.com/@" + h,
    linkedin: "https://www.linkedin.com/in/" + h,
    github: "https://github.com/" + h,
  };
  return map[key];
};

// AVATAR (photo if available, otherwise first letter)
function Avatar({ name, size = 42, uri, online }) {
  const text = (name || "U").trim() || "U";
  const color = AVATAR_COLORS[text.charCodeAt(0) % AVATAR_COLORS.length];
  const inner = uri ? (
    <Image
      source={{ uri }}
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: "#E4E6EB" }}
    />
  ) : (
    <View
      style={{
        width: size, height: size, borderRadius: size / 2, backgroundColor: color,
        alignItems: "center", justifyContent: "center",
      }}
    >
      <Text style={{ color: "#fff", fontWeight: "bold", fontSize: size * 0.42 }}>
        {text.charAt(0).toUpperCase()}
      </Text>
    </View>
  );
  if (!online) return inner;
  const dot = Math.max(10, Math.round(size * 0.28));
  return (
    <View style={{ width: size, height: size }}>
      {inner}
      <View
        style={{
          position: "absolute", right: 0, bottom: 0, width: dot, height: dot, borderRadius: dot / 2,
          backgroundColor: "#31A24C", borderWidth: 2, borderColor: "#FFFFFF",
        }}
      />
    </View>
  );
}

// POST IMAGE
function PostImage({ uri }) {
  const [ratio, setRatio] = useState(1);
  useEffect(() => {
    let alive = true;
    Image.getSize(uri, (w, h) => { if (alive && w && h) setRatio(w / h); }, () => {});
    return () => { alive = false; };
  }, [uri]);
  const clamped = Math.min(1.91, Math.max(0.8, ratio));
  return <Image source={{ uri }} style={[styles.postImage, { aspectRatio: clamped }]} resizeMode="cover" />;
}

// POST IMAGES: Facebook-style photo grid (1 to 5+ photos)
function PostImages({ list, onOpen, layout }) {
  const [w, setW] = useState(0);
  const n = list.length;
  if (n === 1) {
    return (
      <TouchableOpacity activeOpacity={0.95} onPress={() => onOpen(0)}>
        <PostImage uri={list[0]} />
      </TouchableOpacity>
    );
  }
  const GAP = 2;
  const cell = (i, width, height, extra) => (
    <TouchableOpacity key={i} activeOpacity={0.9} onPress={() => onOpen(i)} style={{ width, height, overflow: "hidden" }}>
      <Image source={{ uri: list[i] }} style={{ width: "100%", height: "100%" }} resizeMode="cover" />
      {extra ? (
        <View style={styles.moreOverlay}>
          <Text style={styles.moreText}>+{extra}</Text>
        </View>
      ) : null}
    </TouchableOpacity>
  );
  let body = null;
  if (w) {
    const half = (w - GAP) / 2;
    const third = (w - GAP * 2) / 3;
    if (layout === "columns" && n >= 2) {
      const shown = Math.min(n, 6);
      const colOf = (start) => {
        const idx = [];
        for (let i = start; i < shown; i += 2) idx.push(i);
        return idx;
      };
      const hOf = (i) => half * (Math.floor(i / 2) % 2 === 0 ? 1.25 : 0.8);
      body = (
        <View style={{ flexDirection: "row", gap: GAP }}>
          {[0, 1].map((c) => (
            <View key={c} style={{ gap: GAP }}>
              {colOf(c).map((i) => cell(i, half, hOf(i), i === 5 && n > 6 ? n - 6 : 0))}
            </View>
          ))}
        </View>
      );
    } else if (layout === "frame" && n >= 2) {
      const thumbs = [1, 2, 3, 4].filter((i) => i < n);
      const tw = (w - GAP * (thumbs.length - 1)) / thumbs.length;
      body = (
        <View style={{ gap: GAP }}>
          {cell(0, w, w * 0.75)}
          <View style={{ flexDirection: "row", gap: GAP }}>
            {thumbs.map((i) => cell(i, tw, tw, i === 4 && n > 5 ? n - 5 : 0))}
          </View>
        </View>
      );
    } else if (n === 2) {
      body = <View style={{ flexDirection: "row", gap: GAP }}>{cell(0, half, half)}{cell(1, half, half)}</View>;
    } else if (n === 3) {
      body = (
        <View style={{ gap: GAP }}>
          {cell(0, w, w * 0.66)}
          <View style={{ flexDirection: "row", gap: GAP }}>{cell(1, half, half * 0.75)}{cell(2, half, half * 0.75)}</View>
        </View>
      );
    } else if (n === 4) {
      body = (
        <View style={{ gap: GAP }}>
          <View style={{ flexDirection: "row", gap: GAP }}>{cell(0, half, half)}{cell(1, half, half)}</View>
          <View style={{ flexDirection: "row", gap: GAP }}>{cell(2, half, half)}{cell(3, half, half)}</View>
        </View>
      );
    } else {
      body = (
        <View style={{ gap: GAP }}>
          <View style={{ flexDirection: "row", gap: GAP }}>{cell(0, half, half * 0.8)}{cell(1, half, half * 0.8)}</View>
          <View style={{ flexDirection: "row", gap: GAP }}>
            {cell(2, third, third * 0.9)}
            {cell(3, third, third * 0.9)}
            {cell(4, third, third * 0.9, n > 5 ? n - 5 : 0)}
          </View>
        </View>
      );
    }
  }
  return (
    <View style={styles.imgGrid} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {body}
    </View>
  );
}

// VIDEO PLAYER
function PostVideo({ uri, style, autoSize = false }) {
  const player = useVideoPlayer(uri, (p) => { p.loop = false; });
  const [ratio, setRatio] = useState(16 / 9);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    if (!autoSize) return;
    const readSize = () => {
      try {
        const size = player.videoTrack?.size;
        if (size?.width && size?.height) setRatio(size.width / size.height);
      } catch (e) {}
    };
    readSize();
    const subs = [];
    try {
      subs.push(player.addListener("videoTrackChange", readSize));
      subs.push(player.addListener("statusChange", readSize));
    } catch (e) {}
    return () => subs.forEach((s) => { try { s.remove(); } catch (e) {} });
  }, [player, autoSize]);

  if (!autoSize) {
    return <VideoView player={player} style={style} nativeControls contentFit="contain" />;
  }
  const clamped = Math.min(1.78, Math.max(0.5, ratio));
  const height = width ? Math.min(width / clamped, MEDIA_MAX_HEIGHT) : 300;
  return (
    <View style={styles.videoBox} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
      <VideoView player={player} style={{ width: "100%", height }} nativeControls contentFit="contain" />
    </View>
  );
}

// REELS: one full-screen looping video, plays only while it is the visible one
function ReelVideo({ uri, active }) {
  const player = useVideoPlayer(uri, (p) => { p.loop = true; });
  const [manualPause, setManualPause] = useState(false);
  useEffect(() => {
    try {
      if (active && !manualPause) player.play();
      else player.pause();
    } catch (e) {}
  }, [active, manualPause]);
  return (
    <Pressable style={{ width: "100%", height: "100%" }} onPress={() => setManualPause((v) => !v)}>
      <VideoView player={player} style={{ width: "100%", height: "100%" }} contentFit="cover" nativeControls={false} />
      {manualPause && active ? (
        <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center" }} pointerEvents="none">
          <Ionicons name="play" size={72} color="rgba(255,255,255,0.85)" />
        </View>
      ) : null}
    </Pressable>
  );
}

// CALL: video / audio elements (web only)
function StreamVideo({ stream, muted, mirror }) {
  const ref = useRef(null);
  useEffect(() => { if (ref.current) ref.current.srcObject = stream || null; }, [stream]);
  return React.createElement("video", {
    ref, autoPlay: true, playsInline: true, muted: !!muted,
    style: { width: "100%", height: "100%", objectFit: "cover", transform: mirror ? "scaleX(-1)" : "none", backgroundColor: "#000" },
  });
}
function StreamAudio({ stream, onBlocked }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.srcObject = stream || null;
    if (stream) {
      const p = el.play();
      if (p && p.catch) p.catch(() => { if (onBlocked) onBlocked(); });
    }
  }, [stream]);
  return React.createElement("audio", { ref, autoPlay: true, playsInline: true });
}

function CallView({
  call, incoming, localStream, remoteStream, secs, muted, camOff, facing, speakerOn,
  onAccept, onDecline, onEnd, onMute, onCam, onFlip, onSpeaker,
}) {
  const fmt = (t) => Math.floor(t / 60) + ":" + String(t % 60).padStart(2, "0");
  const [soundBlocked, setSoundBlocked] = useState(false);

  if (incoming && !call) {
    return (
      <View style={styles.callOverlay}>
        <View style={styles.callCenter}>
          <Avatar name={incoming.name} size={110} />
          <Text style={styles.callName}>{incoming.name}</Text>
          <Text style={styles.callSub}>Incoming {incoming.kind === "video" ? "video" : "audio"} call…</Text>
        </View>
        <View style={styles.callBtns}>
          <TouchableOpacity style={[styles.callBtn, { backgroundColor: "#E41E3F" }]} onPress={onDecline}>
            <Ionicons name="call" size={28} color="#fff" style={{ transform: [{ rotate: "135deg" }] }} />
          </TouchableOpacity>
          <TouchableOpacity style={[styles.callBtn, { backgroundColor: "#31A24C" }]} onPress={onAccept}>
            <Ionicons name={incoming.kind === "video" ? "videocam" : "call"} size={28} color="#fff" />
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  if (!call) return null;
  const video = call.kind === "video";
  const status = call.status === "connected" ? fmt(secs) : call.status === "calling" ? "Calling…" : "Connecting…";
  const localHasVideo = !!localStream && localStream.getVideoTracks().length > 0;
  const camOn = localHasVideo && !camOff;
  const showRemoteVideo = video && !!remoteStream && remoteStream.getVideoTracks().length > 0;
  const showSelfBg = video && !showRemoteVideo && camOn;

  return (
    <View style={styles.callOverlay}>
      {showRemoteVideo ? (
        <View style={styles.callRemote}><StreamVideo stream={remoteStream} muted /></View>
      ) : null}
      {remoteStream ? <StreamAudio stream={remoteStream} onBlocked={() => setSoundBlocked(true)} /> : null}

      {soundBlocked && remoteStream ? (
        <TouchableOpacity
          style={styles.soundBtn}
          onPress={() => {
            document.querySelectorAll("audio,video").forEach((el) => { try { el.play(); } catch (e) {} });
            setSoundBlocked(false);
          }}
        >
          <Ionicons name="volume-high" size={20} color="#111" />
          <Text style={styles.soundBtnText}>Tap to turn on sound</Text>
        </TouchableOpacity>
      ) : null}

      {showSelfBg ? (
        <View style={styles.callRemote}>
          <StreamVideo stream={localStream} muted mirror={facing === "user"} />
          <View style={styles.callDim} />
        </View>
      ) : null}

      {showRemoteVideo ? (
        <View style={styles.callTopInfo}>
          <Text style={styles.callName}>{call.peerName}</Text>
          <Text style={styles.callSub}>{status}</Text>
        </View>
      ) : (
        <View style={showSelfBg ? styles.callTopCenter : styles.callCenter}>
          <Avatar name={call.peerName} size={showSelfBg ? 92 : 120} />
          <Text style={styles.callName}>{call.peerName}</Text>
          <Text style={styles.callSub}>{status}</Text>
        </View>
      )}

      {showRemoteVideo && camOn ? (
        <View style={styles.callLocal}>
          <StreamVideo stream={localStream} muted mirror={facing === "user"} />
        </View>
      ) : null}

      <View style={styles.callBtns}>
        <TouchableOpacity style={[styles.callBtn, camOn && styles.callBtnOn]} onPress={onCam}>
          <Ionicons name={camOn ? "videocam" : "videocam-off"} size={26} color={camOn ? "#111" : "#fff"} />
        </TouchableOpacity>
        <TouchableOpacity style={[styles.callBtn, muted && styles.callBtnOn]} onPress={onMute}>
          <Ionicons name={muted ? "mic-off" : "mic"} size={26} color={muted ? "#111" : "#fff"} />
        </TouchableOpacity>
        <TouchableOpacity style={[styles.callBtn, speakerOn && styles.callBtnOn]} onPress={onSpeaker}>
          <Ionicons name={speakerOn ? "volume-high" : "volume-medium"} size={26} color={speakerOn ? "#111" : "#fff"} />
        </TouchableOpacity>
        {camOn ? (
          <TouchableOpacity style={styles.callBtn} onPress={onFlip}>
            <Ionicons name="camera-reverse" size={26} color="#fff" />
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity style={[styles.callBtn, { backgroundColor: "#E41E3F" }]} onPress={onEnd}>
          <Ionicons name="call" size={26} color="#fff" style={{ transform: [{ rotate: "135deg" }] }} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

// VOICE MESSAGE PLAYER
function VoiceBubble({ uri, mine }) {
  const player = useAudioPlayer(uri);
  const status = useAudioPlayerStatus(player);
  const total = status.duration || 0;
  const current = status.currentTime || 0;
  const pct = total ? Math.min(100, (current / total) * 100) : 0;
  const toggle = () => {
    if (status.playing) player.pause();
    else {
      if (total && current >= total - 0.1) player.seekTo(0);
      player.play();
    }
  };
  const fmt = (t) => {
    const sec = Math.round(t || 0);
    return Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0");
  };
  return (
    <View style={styles.voiceRow}>
      <TouchableOpacity onPress={toggle} style={styles.voicePlay}>
        <Ionicons name={status.playing ? "pause" : "play"} size={18} color={BLUE} />
      </TouchableOpacity>
      <View style={styles.voiceTrack}>
        <View style={[styles.voiceFill, { width: pct + "%", backgroundColor: mine ? "#fff" : BLUE }]} />
      </View>
      <Text style={[styles.voiceTime, mine && { color: "#D6E6FF" }]}>
        {fmt(status.playing || current ? current : total)}
      </Text>
    </View>
  );
}

// STORY VIDEO (autoplay, muted loop)
function StoryVideo({ uri }) {
  const player = useVideoPlayer(uri, (p) => { p.loop = true; p.play(); });
  return <VideoView player={player} style={{ width: "100%", height: "100%" }} contentFit="contain" nativeControls={false} />;
}

// PRIVATE CHAT MEDIA
// chat photos / videos / voice / files go to a private bucket and are shown through short-lived signed links.
// older messages that already have a normal https link keep working.
const CHAT_BUCKET = "chat-media";
const signedCache = {};
async function signChatUrl(url) {
  if (!url || !url.startsWith("chat:")) return url;
  const path = url.slice(5);
  const c = signedCache[path];
  if (c && c.exp > Date.now()) return c.url;
  const { data, error } = await supabase.storage.from(CHAT_BUCKET).createSignedUrl(path, 3600);
  if (error || !data) return null;
  signedCache[path] = { url: data.signedUrl, exp: Date.now() + 3300 * 1000 };
  return data.signedUrl;
}
function useChatUrl(url) {
  const [u, setU] = useState(() =>
    url && url.startsWith("chat:") ? (signedCache[url.slice(5)] ? signedCache[url.slice(5)].url : null) : url || null
  );
  useEffect(() => {
    let alive = true;
    if (!url) { setU(null); return; }
    if (!url.startsWith("chat:")) { setU(url); return; }
    signChatUrl(url).then((x) => { if (alive) setU(x); });
    return () => { alive = false; };
  }, [url]);
  return u;
}
function ChatMediaLoading({ style }) {
  return (
    <View style={[style, { alignItems: "center", justifyContent: "center", backgroundColor: "#E4E6EB" }]}>
      <ActivityIndicator color={BLUE} />
    </View>
  );
}
function ChatImage({ url, style }) {
  const u = useChatUrl(url);
  return u ? <Image source={{ uri: u }} style={style} resizeMode="cover" /> : <ChatMediaLoading style={style} />;
}
function ChatVideo({ url, style }) {
  const u = useChatUrl(url);
  return u ? <PostVideo uri={u} style={style} /> : <ChatMediaLoading style={style} />;
}
function ChatVoice({ url, mine }) {
  const u = useChatUrl(url);
  return u ? <VoiceBubble uri={u} mine={mine} /> : <ActivityIndicator color={BLUE} />;
}

export default function App() {
  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [mode, setMode] = useState("login");

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [otpStep, setOtpStep] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [resetMode, setResetMode] = useState(false);
  const [recovery, setRecovery] = useState(false);
  const [recoveryPw, setRecoveryPw] = useState("");
  const [recoveryPw2, setRecoveryPw2] = useState("");

  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState("");
  const [noticeType, setNoticeType] = useState("info");

  const [posts, setPosts] = useState([]);
  const [postText, setPostText] = useState("");
  const [selectedImage, setSelectedImage] = useState(null);
  const [selectedVideo, setSelectedVideo] = useState(null);
  const [postsLoading, setPostsLoading] = useState(false);
  const [menuPostId, setMenuPostId] = useState(null);

  const [likes, setLikes] = useState({});
  const [likeCounts, setLikeCounts] = useState({});
  const [reactionStats, setReactionStats] = useState({});
  const [pickerPostId, setPickerPostId] = useState(null);
  const [commentCounts, setCommentCounts] = useState({});
  const [expandedComments, setExpandedComments] = useState({});
  const [comments, setComments] = useState({});
  const [commentInputs, setCommentInputs] = useState({});
  const [commentLoading, setCommentLoading] = useState({});

  const [activeTab, setActiveTab] = useState("home");

  // PEOPLE, NOTIFICATIONS, MESSENGER
  const [profiles, setProfiles] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [showMessenger, setShowMessenger] = useState(false);
  const [chatUser, setChatUser] = useState(null);
  const [allMessages, setAllMessages] = useState([]);
  const [chatInput, setChatInput] = useState("");
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [recording, setRecording] = useState(false);
  const [recSeconds, setRecSeconds] = useState(0);
  const [sendingMedia, setSendingMedia] = useState(false);
  const [showEmoji, setShowEmoji] = useState(false);
  const [onlineIds, setOnlineIds] = useState({});
  const [reactions, setReactions] = useState([]); // message reactions
  const [msgMenu, setMsgMenu] = useState(null);   // message whose menu is open
  const [editingMsg, setEditingMsg] = useState(null);
  const [replyMsg, setReplyMsg] = useState(null);
  const [forwardMsg, setForwardMsg] = useState(null);
  const [chatSearch, setChatSearch] = useState(null); // null = closed
  const [chatMenu, setChatMenu] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [panelTab, setPanelTab] = useState("emoji");
  const [peerTyping, setPeerTyping] = useState(false);
  const [prefs, setPrefs] = useState({}); // { peerId: { muted, pinned, archived, cleared_at } }
  const [mTab, setMTab] = useState("chats"); // chats | people | notifs | menu
  const [mFilter, setMFilter] = useState("all"); // all | unread | groups | requests | archived
  const [mSearch, setMSearch] = useState("");
  const [convoMenu, setConvoMenu] = useState(null);
  const [showCompose, setShowCompose] = useState(false);
  const [composeSearch, setComposeSearch] = useState("");
  const [noteEdit, setNoteEdit] = useState(false);
  const [noteText, setNoteText] = useState("");
  const [storyFromMessenger, setStoryFromMessenger] = useState(false);

  // FACEBOOK-STYLE EXTRAS
  const { width: winW } = useWindowDimensions();
  const wide = Platform.OS === "web" && winW >= 1100;
  const [selectedImages, setSelectedImages] = useState([]);
  const [showPostModal, setShowPostModal] = useState(false);
  const [postFeeling, setPostFeeling] = useState(null);
  const [postBg, setPostBg] = useState(null);
  const [showFeelings, setShowFeelings] = useState(false);
  const [pollDraft, setPollDraft] = useState(null); // null or array of option texts
  const [taggedDraft, setTaggedDraft] = useState([]);
  const [showTagPicker, setShowTagPicker] = useState(false);
  const [pollVotes, setPollVotes] = useState([]); // { post_id (string), user_id, option_idx }
  const [photoViewer, setPhotoViewer] = useState(null); // { list, index }
  const [feedCount, setFeedCount] = useState(10);
  const [likeRows, setLikeRows] = useState([]);
  const [reactList, setReactList] = useState(null);
  const [expandedText, setExpandedText] = useState({});
  const [profileTab, setProfileTab] = useState("posts");
  const [showCreateMenu, setShowCreateMenu] = useState(false);
  const [postLocation, setPostLocation] = useState("");
  const [showLocation, setShowLocation] = useState(false);
  const [postLayout, setPostLayout] = useState("classic"); // classic | columns | frame
  const [dashRange, setDashRange] = useState("30");
  const [postViews, setPostViews] = useState({}); // { postId: number of different people who saw it }
  const [highlights, setHighlights] = useState([]);
  const [hlPicker, setHlPicker] = useState(null); // story being added to a highlight
  const [hlTitle, setHlTitle] = useState("");
  const [hlViewer, setHlViewer] = useState(null); // { hl, index }
  const [showGif, setShowGif] = useState(false);
  const [gifQ, setGifQ] = useState("");
  const [gifList, setGifList] = useState([]);
  const [gifLoading, setGifLoading] = useState(false);
  const pendingViews = useRef(new Set());
  const viewsLogged = useRef(new Set()); // today | 7 | 30
  const [showHlNew, setShowHlNew] = useState(false);
  const [hlSel, setHlSel] = useState({});

  // make a highlight by picking several of my current stories (profile -> Highlights -> New)
  const createHighlightFromStories = async () => {
    const chosen = stories.filter((st) => st.user_id === me && hlSel[st.id]);
    if (!chosen.length) { showMessage("কমপক্ষে একটি Story বেছে নাও", "error"); return; }
    const items = chosen.map((st) => ({
      image_url: st.image_url || null, video_url: st.video_url || null,
      text_content: st.text_content || null, bg_color: st.bg_color || null,
    }));
    const { data, error } = await supabase
      .from("highlights")
      .insert({ user_id: me, title: hlTitle.trim() || "Highlights", items })
      .select()
      .single();
    if (error) { showMessage("Highlight বানানো যায়নি: " + error.message, "error"); return; }
    setHighlights((prev) => [...prev, data]);
    setShowHlNew(false);
    setHlTitle("");
    setHlSel({});
    showMessage("Highlight তৈরি হয়েছে!", "success");
  };
  const [hiddenPosts, setHiddenPosts] = useState(() => {
    try {
      return Platform.OS === "web" && typeof localStorage !== "undefined" ? JSON.parse(localStorage.getItem("sh_hidden") || "{}") : {};
    } catch (e) { return {}; }
  });
  const hidePost = (id) => {
    setHiddenPosts((prev) => {
      const n = { ...prev, [id]: true };
      try { if (Platform.OS === "web" && typeof localStorage !== "undefined") localStorage.setItem("sh_hidden", JSON.stringify(n)); } catch (e) {}
      return n;
    });
  };
  const [notifSeen, setNotifSeen] = useState(() => {
    try {
      return Platform.OS === "web" && typeof localStorage !== "undefined" ? Number(localStorage.getItem("sh_notif_seen") || 0) : 0;
    } catch (e) { return 0; }
  });

  // GROUP CHAT
  const [groups, setGroups] = useState([]);
  const [groupMembers, setGroupMembers] = useState([]);
  const [groupMsgs, setGroupMsgs] = useState([]);
  const [groupChat, setGroupChat] = useState(null); // open group id
  const [showNewGroup, setShowNewGroup] = useState(false);
  const [ngName, setNgName] = useState("");
  const [ngSel, setNgSel] = useState({});
  const [groupInput, setGroupInput] = useState("");
  const [groupSending, setGroupSending] = useState(false);
  const [showGroupInfo, setShowGroupInfo] = useState(false);
  const groupScrollRef = useRef(null);
  const [showDelete, setShowDelete] = useState(false);
  const [delText, setDelText] = useState("");
  const [dark, setDark] = useState(() => {
    try { return Platform.OS === "web" && typeof localStorage !== "undefined" && localStorage.getItem("sh_dark") === "1"; }
    catch (e) { return false; }
  });
  const typingRef = useRef(null);
  const typingTimer = useRef(null);
  const lastTypingSent = useRef(0);

  // SOCIAL EXTRAS
  const [showSearch, setShowSearch] = useState(false);
  const [searchText, setSearchText] = useState("");
  const [searchTab, setSearchTab] = useState("people");
  const [postPrivacy, setPostPrivacy] = useState("public");
  const [mentionsDraft, setMentionsDraft] = useState([]);
  const [shareTarget, setShareTarget] = useState(null);
  const [shareCaption, setShareCaption] = useState("");
  const [editingPost, setEditingPost] = useState(null); // { id, text }
  const [replyTo, setReplyTo] = useState(null); // { postId, commentId, name }
  const [commentLikes, setCommentLikes] = useState([]);
  const [saved, setSaved] = useState([]); // post ids (strings)
  const [blocks, setBlocks] = useState([]); // user ids I blocked
  const [reportTarget, setReportTarget] = useState(null); // { type, id }
  const [friendReqs, setFriendReqs] = useState([]);
  const [reelH, setReelH] = useState(0);
  const [reelIdx, setReelIdx] = useState(0);
  const [menuView, setMenuView] = useState(null); // "saved" | "blocked" | null

  useEffect(() => {
    if (!recording) return;
    setRecSeconds(0);
    const t = setInterval(() => setRecSeconds((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [recording]);

  // SETTINGS
  const [newName, setNewName] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [settingsLoading, setSettingsLoading] = useState(false);

  // PROFILE
  const [viewUserId, setViewUserId] = useState(null); // null = my own profile
  const [profileBusy, setProfileBusy] = useState(false);
  const [bioText, setBioText] = useState("");
  const [follows, setFollows] = useState([]);
  const [followList, setFollowList] = useState(null); // "followers" | "following" | null
  const [editDetails, setEditDetails] = useState(false);
  const [draft, setDraft] = useState({});

  // STORIES
  const [stories, setStories] = useState([]);
  const [viewer, setViewer] = useState(null); // { gi: group index, si: story index }
  const [storyProgress, setStoryProgress] = useState(0);
  const [viewed, setViewed] = useState({});
  const [creating, setCreating] = useState(false);
  const [sDraft, setSDraft] = useState({ mode: null, asset: null, text: "", bg: STORY_BGS[0] });
  const [storyViews, setStoryViews] = useState([]);
  const [storyReacts, setStoryReacts] = useState([]);
  const [showViewers, setShowViewers] = useState(false);
  const [storyReply, setStoryReply] = useState("");
  const [storyPaused, setStoryPaused] = useState(false);
  const [flyEmoji, setFlyEmoji] = useState(null);
  const [storyToast, setStoryToast] = useState("");
  const pausedRef = useRef(false);
  const viewLogged = useRef({});

  const chatUserRef = useRef(null);
  const pendingStats = useRef(new Set());
  const statsLoaded = useRef(new Set());
  const needStats = (id) => {
    const k = String(id);
    if (!statsLoaded.current.has(k)) pendingStats.current.add(k);
  };
  const chatScrollRef = useRef(null);

  const me = session?.user?.id;

  const userName =
    session?.user?.user_metadata?.full_name ||
    session?.user?.email?.split("@")[0] ||
    "User";

  const showMessage = (message, type = "info") => {
    setNotice(message);
    setNoticeType(type);
    if (Platform.OS !== "web") Alert.alert("ShakilHub", message);
  };

  // AUTO HIDE NOTICE
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 3500);
    return () => clearTimeout(timer);
  }, [notice]);

  useEffect(() => { chatUserRef.current = chatUser; }, [chatUser]);

  // while a chat is open: mark incoming messages as seen, and refresh every 15s as a safety net
  useEffect(() => {
    if (!me || !chatUser) return;
    markRead(chatUser.id);
  }, [chatUser?.id, allMessages.length]);
  useEffect(() => {
    if (!me || !chatUser) return;
    const t = setInterval(() => { fetchMessages(); }, 15000);
    return () => clearInterval(t);
  }, [chatUser?.id, me]);

  // TYPING INDICATOR
  useEffect(() => {
    if (!me || !chatUser) { setPeerTyping(false); return; }
    const ch = supabase.channel("typing-" + [me, chatUser.id].sort().join("_"));
    ch.on("broadcast", { event: "typing" }, ({ payload }) => {
      if (payload && payload.from === chatUser.id) {
        setPeerTyping(true);
        clearTimeout(typingTimer.current);
        typingTimer.current = setTimeout(() => setPeerTyping(false), 3000);
      }
    }).subscribe();
    typingRef.current = ch;
    return () => {
      clearTimeout(typingTimer.current);
      typingRef.current = null;
      supabase.removeChannel(ch);
    };
  }, [me, chatUser?.id]);

  const notifyTyping = (text) => {
    const ch = typingRef.current;
    if (!ch || !text) return;
    const now = Date.now();
    if (now - lastTypingSent.current > 1500) {
      lastTypingSent.current = now;
      ch.send({ type: "broadcast", event: "typing", payload: { from: me } });
    }
  };

  // WEB: tab title, icon, manifest (installable app) and a tiny service worker
  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    try {
      document.title = "ShakilHub";
      const head = document.head;
      const link = (rel, href, extra) => {
        let el = head.querySelector('link[rel="' + rel + '"]');
        if (!el) { el = document.createElement("link"); el.rel = rel; head.appendChild(el); }
        el.href = href;
        if (extra) Object.keys(extra).forEach((k) => el.setAttribute(k, extra[k]));
      };
      const meta = (name, content) => {
        let el = head.querySelector('meta[name="' + name + '"]');
        if (!el) { el = document.createElement("meta"); el.name = name; head.appendChild(el); }
        el.content = content;
      };
      link("manifest", "/manifest.json");
      link("icon", "/favicon.png", { type: "image/png" });
      link("apple-touch-icon", "/apple-touch-icon.png");
      meta("theme-color", "#0A1F9C");
      meta("apple-mobile-web-app-capable", "yes");
      meta("apple-mobile-web-app-title", "ShakilHub");
      if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
    } catch (e) {}
  }, []);

  // DARK MODE (web): inverts the page colours, keeps photos/videos and full-screen overlays natural
  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    let st = document.getElementById("sh-dark-style");
    if (!st) {
      st = document.createElement("style");
      st.id = "sh-dark-style";
      st.textContent =
        "html.sh-dark{background:#0a0a0a}" +
        "html.sh-dark #root{filter:invert(1) hue-rotate(180deg)}" +
        "html.sh-dark [style*=\"background-image\"],html.sh-dark video," +
        "html.sh-dark [style*=\"z-index: 100\"],html.sh-dark [style*=\"z-index: 300\"],html.sh-dark [style*=\"z-index: 77\"]" +
        "{filter:invert(1) hue-rotate(180deg)}";
      document.head.appendChild(st);
    }
    document.documentElement.classList.toggle("sh-dark", dark);
    try { localStorage.setItem("sh_dark", dark ? "1" : "0"); } catch (e) {}
  }, [dark]);

  // ONLINE STATUS (green dot) + LAST SEEN
  useEffect(() => {
    if (!me) { setOnlineIds({}); return; }

    const channel = supabase.channel("online-users", { config: { presence: { key: me } } });
    channel
      .on("presence", { event: "sync" }, () => {
        const state = channel.presenceState();
        const map = {};
        Object.keys(state).forEach((k) => { map[k] = true; });
        setOnlineIds(map);
      })
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") await channel.track({ at: Date.now() });
      });

    const beat = () => {
      supabase.from("profiles").update({ last_seen: new Date().toISOString() }).eq("id", me)
        .then(() => {}, () => {});
    };
    beat();
    const timer = setInterval(beat, 60000);
    if (Platform.OS === "web" && typeof window !== "undefined") {
      window.addEventListener("beforeunload", beat);
    }

    return () => {
      clearInterval(timer);
      if (Platform.OS === "web" && typeof window !== "undefined") {
        window.removeEventListener("beforeunload", beat);
      }
      beat();
      supabase.removeChannel(channel);
    };
  }, [me]);

  // LINKS: https://site/?post=ID and https://site/?u=USERID
  const [deepLink, setDeepLink] = useState(() => {
    try {
      if (Platform.OS === "web" && typeof window !== "undefined") {
        const q = new URLSearchParams(window.location.search);
        if (q.get("post")) return { type: "post", id: q.get("post") };
        if (q.get("u")) return { type: "user", id: q.get("u") };
      }
    } catch (e) {}
    return null;
  });
  const [deepPostId, setDeepPostId] = useState(null);
  const clearUrl = () => {
    try {
      if (Platform.OS === "web" && typeof window !== "undefined") window.history.replaceState({}, "", window.location.pathname);
    } catch (e) {}
  };
  useEffect(() => {
    if (!me || !deepLink || postsLoading || posts.length === 0) return;
    if (deepLink.type === "user") { openProfile(deepLink.id); clearUrl(); }
    else setDeepPostId(deepLink.id);
    setDeepLink(null);
  }, [me, deepLink, postsLoading, posts.length]);

  // NOTIFICATIONS: unread badge (everything newer than the last time the tab was closed)
  const markNotifSeen = () => {
    const t = Date.now();
    setNotifSeen(t);
    try {
      if (Platform.OS === "web" && typeof localStorage !== "undefined") localStorage.setItem("sh_notif_seen", String(t));
    } catch (e) {}
  };
  useEffect(() => {
    if (activeTab !== "notifications") return;
    return () => markNotifSeen();
  }, [activeTab]);
  useEffect(() => {
    if (!me || !posts.length) return;
    fetchNotifications();
    const t = setInterval(() => { fetchNotifications(); }, 60000);
    return () => clearInterval(t);
  }, [me, posts.length, profiles.length]);

  // count a "view" once per person for every post that was drawn (not my own posts)
  useEffect(() => {
    if (!me || !pendingViews.current.size) return;
    const ids = Array.from(pendingViews.current).filter((id) => !viewsLogged.current.has(id));
    pendingViews.current.clear();
    if (!ids.length) return;
    ids.forEach((id) => viewsLogged.current.add(id));
    supabase
      .from("post_views")
      .upsert(ids.map((id) => ({ post_id: id, viewer_id: me })), { onConflict: "post_id,viewer_id", ignoreDuplicates: true })
      .then(() => {}, () => {});
  });

  // dashboard: how many different people saw my posts
  useEffect(() => {
    if (menuView !== "dashboard" || !me) return;
    let alive = true;
    (async () => {
      const ids = posts.filter((x) => x.user_id === me).map((x) => String(x.id));
      const counts = {};
      for (let i = 0; i < ids.length; i += 50) {
        const chunk = ids.slice(i, i + 50);
        const { data, error } = await supabase.from("post_views").select("post_id").in("post_id", chunk);
        if (error) { console.log("Views load error:", error.message); return; }
        (data || []).forEach((r) => { counts[r.post_id] = (counts[r.post_id] || 0) + 1; });
      }
      if (alive) setPostViews(counts);
    })();
    return () => { alive = false; };
  }, [menuView, posts.length, me]);

  // highlights (saved stories on the profile)
  useEffect(() => {
    if (!me) { setHighlights([]); return; }
    fetchHighlights();
  }, [me]);

  // highlight viewer: next item every 5 seconds
  useEffect(() => {
    if (!hlViewer) return;
    const t = setTimeout(() => {
      setHlViewer((v) => (v && v.index < v.hl.items.length - 1 ? { ...v, index: v.index + 1 } : null));
    }, 5000);
    return () => clearTimeout(t);
  }, [hlViewer?.index, hlViewer?.hl?.id]);

  // GIF search (needs EXPO_PUBLIC_GIPHY_KEY)
  useEffect(() => {
    if (!showGif || !GIPHY_KEY) return;
    const t = setTimeout(async () => {
      setGifLoading(true);
      try {
        const q = gifQ.trim();
        const url = q
          ? `https://api.giphy.com/v1/gifs/search?api_key=${GIPHY_KEY}&q=${encodeURIComponent(q)}&limit=24&rating=pg-13`
          : `https://api.giphy.com/v1/gifs/trending?api_key=${GIPHY_KEY}&limit=24&rating=pg-13`;
        const res = await fetch(url);
        const json = await res.json();
        setGifList((json.data || []).map((g) => ({ id: g.id, thumb: g.images.fixed_height_small.url, url: g.images.downsized_medium.url })));
      } catch (e) { setGifList([]); }
      setGifLoading(false);
    }, 350);
    return () => clearTimeout(t);
  }, [gifQ, showGif]);

  // load likes/comments for the posts that were just drawn on screen
  useEffect(() => {
    if (pendingStats.current.size) {
      const ids = Array.from(pendingStats.current);
      pendingStats.current.clear();
      ensureStats(ids);
    }
  });

  // after a story that was opened from Messenger ends, go back to Messenger
  useEffect(() => {
    if (!viewer && !creating && storyFromMessenger) {
      setStoryFromMessenger(false);
      setShowMessenger(true);
    }
  }, [viewer, creating, storyFromMessenger]);

  // AUTO CLOSE REACTION PICKER
  useEffect(() => {
    if (!pickerPostId) return;
    const timer = setTimeout(() => setPickerPostId(null), 5000);
    return () => clearTimeout(timer);
  }, [pickerPostId]);

  // SESSION
  useEffect(() => {
    let mounted = true;
    const loadSession = async () => {
      const { data, error } = await supabase.auth.getSession();
      if (!mounted) return;
      if (error) showMessage(error.message, "error");
      setSession(data?.session ?? null);
      setAuthLoading(false);
    };
    loadSession();
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, newSession) => {
      if (_event === "PASSWORD_RECOVERY") setRecovery(true);
      if (mounted) setSession(newSession);
    });
    return () => { mounted = false; subscription.unsubscribe(); };
  }, []);

  // LOAD DATA + REALTIME MESSAGES AFTER LOGIN
  useEffect(() => {
    if (!me) {
      setPosts([]); setLikes({}); setLikeCounts({}); setCommentCounts({}); setReactionStats({}); setLikeRows([]);
      statsLoaded.current = new Set(); pendingStats.current = new Set();
      setProfiles([]); setAllMessages([]); setNotifications([]);
      setChatUser(null); setShowMessenger(false); setViewUserId(null); setFollows([]); setStories([]); setViewer(null); setSaved([]); setBlocks([]); setFriendReqs([]);
      return;
    }

    // create the profile row on first login (only name, so photos are never overwritten)
    supabase
      .from("profiles")
      .upsert({ id: me, name: userName }, { onConflict: "id" })
      .then(({ error }) => {
        if (error) console.log("Profile save error:", error.message);
        fetchProfiles();
      });

    fetchPosts();
    fetchMessages();
    fetchFollows();
    fetchStories();
    fetchHighlights();
    fetchReactions();
    fetchPrefs();
    fetchExtras();

    const channel = supabase
      .channel("messages-" + me)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages", filter: `receiver_id=eq.${me}` },
        (payload) => {
          const message = payload.new;
          const chatOpen = chatUserRef.current?.id === message.sender_id;
          addMessage(chatOpen ? { ...message, read: true } : message);
          if (chatOpen) {
            supabase.from("messages").update({ read: true }).eq("id", message.id).then(() => {});
          }
        }
      )
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "messages" },
        (payload) => {
          const m = payload.new;
          if (!m || (m.sender_id !== me && m.receiver_id !== me)) return;
          setAllMessages((prev) => prev.map((x) => (x.id === m.id ? { ...x, ...m } : x)));
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "message_reactions" },
        () => { fetchReactions(); }
      )
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [me]);

  // REFRESH WHEN TAB CHANGES
  useEffect(() => {
    if (!me) return;
    if (activeTab === "friends" || showMessenger) fetchProfiles();
    if (activeTab === "home") fetchStories();
    if (activeTab === "notifications") fetchNotifications();
  }, [activeTab, showMessenger]);

  // ---------- DERIVED DATA ----------
  const profileMap = useMemo(() => {
    const map = {};
    profiles.forEach((p) => { map[p.id] = p; });
    return map;
  }, [profiles]);

  // keep the bio box in sync with the saved bio
  const myBio = profileMap[me]?.bio || "";
  useEffect(() => { setBioText(myBio); }, [myBio]);

  const avatarOf = (id) => profileMap[id]?.avatar_url || null;
  const followersOf = (id) => follows.filter((f) => f.following_id === id).map((f) => f.follower_id);
  const followingOf = (id) => follows.filter((f) => f.follower_id === id).map((f) => f.following_id);
  const isBlocked = (id) => blocks.includes(id);
  const canSee = (post) =>
    post.user_id === me ||
    ((!post.privacy || post.privacy === "public" || (post.privacy === "followers" && follows.some((f) => f.follower_id === me && f.following_id === post.user_id))) &&
      !blocks.includes(post.user_id));
  const visiblePosts = posts.filter(canSee);
  const postById = (id) => posts.find((x) => String(x.id) === String(id));

  const friendStatus = (id) => {
    const r = friendReqs.find(
      (x) => (x.sender_id === me && x.receiver_id === id) || (x.sender_id === id && x.receiver_id === me)
    );
    if (!r) return { state: "none" };
    if (r.status === "accepted") return { state: "friends", row: r };
    return { state: r.sender_id === me ? "sent" : "received", row: r };
  };
  const friendIdsOf = (uid) =>
    friendReqs
      .filter((x) => x.status === "accepted" && (x.sender_id === uid || x.receiver_id === uid))
      .map((x) => (x.sender_id === uid ? x.receiver_id : x.sender_id));
  const mutualCount = (uid) => {
    const mineSet = new Set(friendIdsOf(me));
    return friendIdsOf(uid).filter((i) => mineSet.has(i) && i !== me && i !== uid).length;
  };
  const friendCount = (id) =>
    friendReqs.filter((x) => x.status === "accepted" && (x.sender_id === id || x.receiver_id === id)).length;
  const incomingReqs = friendReqs.filter((x) => x.status === "pending" && x.receiver_id === me);

  const isOnline = (id) => !!onlineIds[id];
  const activeText = (id) => {
    if (onlineIds[id]) return "Active now";
    const ls = profileMap[id]?.last_seen;
    if (!ls) return "";
    const diff = Date.now() - new Date(ls).getTime();
    if (diff < 60000) return "Active just now";
    if (diff < 3600000) return "Active " + Math.floor(diff / 60000) + "m ago";
    if (diff < 86400000) return "Active " + Math.floor(diff / 3600000) + "h ago";
    return "Active " + Math.floor(diff / 86400000) + "d ago";
  };
  const iFollow = (id) => follows.some((f) => f.follower_id === me && f.following_id === id);

  const otherPeople = useMemo(() => profiles.filter((p) => p.id !== me && !blocks.includes(p.id)), [profiles, me, blocks]);

  const storyGroups = useMemo(() => {
    const by = {};
    stories.forEach((st) => { (by[st.user_id] = by[st.user_id] || []).push(st); });
    return Object.entries(by)
      .map(([uid, list]) => ({ uid, list, last: list[list.length - 1] }))
      .sort(
        (a, b) =>
          (a.uid === me ? -1 : b.uid === me ? 1 : 0) ||
          new Date(b.last.created_at) - new Date(a.last.created_at)
      );
  }, [stories, me]);

  const visibleMessages = useMemo(
    () =>
      allMessages.filter((m) => {
        const peer = m.sender_id === me ? m.receiver_id : m.sender_id;
        const c = prefs[peer]?.cleared_at;
        return !c || new Date(m.created_at) > new Date(c);
      }),
    [allMessages, prefs, me]
  );

  const conversations = useMemo(() => {
    const latest = {};
    visibleMessages.forEach((m) => {
      const other = m.sender_id === me ? m.receiver_id : m.sender_id;
      if (!latest[other] || new Date(m.created_at) > new Date(latest[other].created_at)) {
        latest[other] = m;
      }
    });
    return Object.entries(latest)
      .map(([id, last]) => ({
        id,
        last,
        user: profileMap[id] || { id, name: "ShakilHub User" },
        unread: visibleMessages.filter((m) => m.sender_id === id && m.receiver_id === me && !m.read).length,
      }))
      .sort((a, b) => new Date(b.last.created_at) - new Date(a.last.created_at));
  }, [visibleMessages, profileMap, me]);

  const unreadTotal = useMemo(
    () => visibleMessages.filter((m) => m.receiver_id === me && !m.read && !prefs[m.sender_id]?.muted).length,
    [visibleMessages, me, prefs]
  );

  const chatMessages = useMemo(() => {
    if (!chatUser) return [];
    return visibleMessages
      .filter(
        (m) =>
          (m.sender_id === me && m.receiver_id === chatUser.id) ||
          (m.sender_id === chatUser.id && m.receiver_id === me)
      )
      .sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
  }, [visibleMessages, chatUser, me]);

  const lastMineMsg = [...chatMessages].reverse().find((x) => x.sender_id === me && !x.deleted);
  const lastMineId = lastMineMsg ? lastMineMsg.id : null;

  // ---------- DATA LOADERS ----------
  // likes + comment counts for just the posts that are shown (50 at a time), instead of every like/comment in the app
  const ensureStats = async (idsIn) => {
    const ids = idsIn.filter((id) => !statsLoaded.current.has(String(id)));
    if (!ids.length || !me) return;
    ids.forEach((id) => statsLoaded.current.add(String(id)));

    for (let i = 0; i < ids.length; i += 50) {
      const chunk = ids.slice(i, i + 50);
      const [lk, cm] = await Promise.all([
        supabase.from("likes").select("post_id,user_id,reaction").in("post_id", chunk),
        supabase.from("comments").select("post_id").in("post_id", chunk),
      ]);
      if (lk.error || cm.error) {
        chunk.forEach((id) => statsLoaded.current.delete(String(id)));
        console.log("Stats load error:", (lk.error || cm.error).message);
        continue;
      }
      const idSet = new Set(chunk.map(String));
      if (posts.some((x) => idSet.has(String(x.id)) && x.poll)) {
        const pv = await supabase.from("poll_votes").select("post_id,user_id,option_idx").in("post_id", chunk.map(String));
        if (!pv.error) {
          setPollVotes((prev) => [
            ...prev.filter((r) => !idSet.has(r.post_id)),
            ...(pv.data || []).map((r) => ({ post_id: String(r.post_id), user_id: r.user_id, option_idx: r.option_idx })),
          ]);
        }
      }
      const rows = (lk.data || []).map((r) => ({ post_id: r.post_id, user_id: r.user_id, reaction: r.reaction || "like" }));

      setLikes((prev) => {
        const n = { ...prev };
        chunk.forEach((id) => { delete n[id]; });
        rows.forEach((r) => { if (r.user_id === me) n[r.post_id] = r.reaction; });
        return n;
      });
      setLikeCounts((prev) => {
        const n = { ...prev };
        chunk.forEach((id) => { n[id] = 0; });
        rows.forEach((r) => { n[r.post_id] = (n[r.post_id] || 0) + 1; });
        return n;
      });
      setReactionStats((prev) => {
        const n = { ...prev };
        chunk.forEach((id) => { n[id] = {}; });
        rows.forEach((r) => { n[r.post_id][r.reaction] = (n[r.post_id][r.reaction] || 0) + 1; });
        return n;
      });
      setLikeRows((prev) => [...prev.filter((r) => !idSet.has(String(r.post_id))), ...rows]);
      setCommentCounts((prev) => {
        const n = { ...prev };
        chunk.forEach((id) => { n[id] = 0; });
        (cm.data || []).forEach((r) => { n[r.post_id] = (n[r.post_id] || 0) + 1; });
        return n;
      });
    }
  };

  const votePoll = async (post, idx) => {
    const pid = String(post.id);
    const cur = pollVotes.find((v) => v.post_id === pid && v.user_id === me);
    const without = (list) => list.filter((v) => !(v.post_id === pid && v.user_id === me));

    if (cur && cur.option_idx === idx) {
      setPollVotes((prev) => without(prev));
      const { error } = await supabase.from("poll_votes").delete().eq("post_id", pid).eq("user_id", me);
      if (error) { showMessage("Vote বাতিল হয়নি: " + error.message, "error"); statsLoaded.current.delete(pid); }
      return;
    }
    setPollVotes((prev) => [...without(prev), { post_id: pid, user_id: me, option_idx: idx }]);
    const { error } = await supabase
      .from("poll_votes")
      .upsert({ post_id: pid, user_id: me, option_idx: idx }, { onConflict: "post_id,user_id" });
    if (error) { showMessage("Vote দেওয়া যায়নি: " + error.message, "error"); statsLoaded.current.delete(pid); }
  };

  const fetchHighlights = async () => {
    const { data, error } = await supabase.from("highlights").select("*").order("created_at", { ascending: true });
    if (error) { console.log("Highlights load error:", error.message); return; }
    setHighlights(data || []);
  };

  const storyItemOf = (st) => ({
    image_url: st.image_url || null, video_url: st.video_url || null,
    text_content: st.text_content || null, bg_color: st.bg_color || null,
  });

  const addToHighlight = async (hl, st) => {
    const items = [...(hl.items || []), storyItemOf(st)];
    const { error } = await supabase.from("highlights").update({ items }).eq("id", hl.id).eq("user_id", me);
    if (error) { toastStory("Highlight এ যোগ হয়নি: " + error.message); return; }
    setHighlights((prev) => prev.map((x) => (x.id === hl.id ? { ...x, items } : x)));
    setHlPicker(null);
    setStoryPaused(false);
    toastStory("Highlight এ যোগ হয়েছে ⭐");
  };

  const createHighlight = async (title, st) => {
    const t = (title || "").trim() || "Highlights";
    const { data, error } = await supabase
      .from("highlights").insert({ user_id: me, title: t, items: [storyItemOf(st)] }).select().single();
    if (error) { toastStory("Highlight বানানো যায়নি: " + error.message); return; }
    setHighlights((prev) => [...prev, data]);
    setHlPicker(null);
    setHlTitle("");
    setStoryPaused(false);
    toastStory("Highlight এ যোগ হয়েছে ⭐");
  };

  const deleteHighlight = async (hl) => {
    setHlViewer(null);
    const { error } = await supabase.from("highlights").delete().eq("id", hl.id).eq("user_id", me);
    if (error) { showMessage("Highlight মুছা যায়নি: " + error.message, "error"); return; }
    setHighlights((prev) => prev.filter((x) => x.id !== hl.id));
  };

  const fetchPosts = async () => {
    setPostsLoading(true);
    try {
      const { data: postData, error: postError } = await supabase
        .from("posts").select("*").order("created_at", { ascending: false });
      if (postError) throw postError;
      setPosts(postData || []);

      statsLoaded.current = new Set(); // likes/comments are (re)loaded only for posts that are on screen
    } catch (error) {
      showMessage("Feed load হয়নি: " + error.message, "error");
    } finally {
      setPostsLoading(false);
    }
  };

  const fetchProfiles = async () => {
    // try with photo columns first; fall back if the SQL migration was not run yet
    let res = await supabase
      .from("profiles")
      .select("*")
      .order("name", { ascending: true });
    if (res.error) {
      res = await supabase.from("profiles").select("id,name").order("name", { ascending: true });
    }
    if (res.error) {
      console.log("Profiles load error:", res.error.message);
      return;
    }
    setProfiles(res.data || []);
  };

  const fetchMessages = async () => {
    const { data, error } = await supabase
      .from("messages").select("*").order("created_at", { ascending: true });
    if (error) { console.log("Messages load error:", error.message); return; }
    setAllMessages(data || []);
  };

  const fetchFollows = async () => {
    const { data, error } = await supabase.from("follows").select("follower_id,following_id");
    if (error) { console.log("Follows load error:", error.message); return; }
    setFollows(data || []);
  };

  const fetchExtras = async () => {
    const [sv, bl, fr] = await Promise.all([
      supabase.from("saved_posts").select("post_id").eq("user_id", me),
      supabase.from("blocks").select("blocked_id").eq("blocker_id", me),
      supabase.from("friend_requests").select("id,sender_id,receiver_id,status"),
    ]);
    if (!sv.error) setSaved((sv.data || []).map((x) => String(x.post_id)));
    if (!bl.error) setBlocks((bl.data || []).map((x) => x.blocked_id));
    if (!fr.error) setFriendReqs(fr.data || []);
  };

  const fetchReactions = async () => {
    const { data, error } = await supabase.from("message_reactions").select("message_id,user_id,emoji");
    if (error) { console.log("Reactions load error:", error.message); return; }
    setReactions(data || []);
  };

  const fetchStoryExtras = async () => {
    const [v, r] = await Promise.all([
      supabase.from("story_views").select("story_id,viewer_id,created_at"),
      supabase.from("story_reactions").select("story_id,user_id,emoji"),
    ]);
    if (!v.error) setStoryViews(v.data || []);
    if (!r.error) setStoryReacts(r.data || []);
  };

  const fetchStories = async () => {
    const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
    const { data, error } = await supabase
      .from("stories").select("*").gte("created_at", since).order("created_at", { ascending: true });
    if (error) { console.log("Stories load error:", error.message); return; }
    setStories(data || []);
    fetchStoryExtras();
  };

  const fetchNotifications = async () => {
    try {
      const myPostIds = posts.filter((p) => p.user_id === me).map((p) => p.id);
      if (myPostIds.length === 0) { setNotifications([]); return; }

      const [commentResult, likeResult] = await Promise.all([
        supabase.from("comments").select("*").in("post_id", myPostIds).neq("user_id", me)
          .order("created_at", { ascending: false }).limit(30),
        supabase.from("likes").select("*").in("post_id", myPostIds).neq("user_id", me).limit(30),
      ]);

      const items = [];
      (commentResult.data || []).forEach((c) => {
        items.push({ id: "c" + c.id, type: "comment", name: c.user_name || "Someone", text: c.content, created_at: c.created_at });
      });
      (likeResult.data || []).forEach((l, index) => {
        items.push({
          id: "l" + (l.id || index), type: "like",
          name: profileMap[l.user_id]?.name || "Someone",
          text: l.reaction || "like", created_at: l.created_at,
        });
      });
      items.sort(
        (a, b) =>
          (b.created_at ? new Date(b.created_at).getTime() : 0) -
          (a.created_at ? new Date(a.created_at).getTime() : 0)
      );
      setNotifications(items);
    } catch (error) {
      console.log("Notification error:", error.message);
    }
  };

  // ---------- AUTH ----------
  const handleAuth = async () => {
    setNotice("");
    const parsed = toLoginEmail(email);
    const cleanEmail = parsed ? parsed.email : "";

    if (!email.trim() || !password.trim()) { showMessage("Email/Mobile নাম্বার এবং Password দিতে হবে", "error"); return; }
    if (!parsed) { showMessage("সঠিক Email বা Mobile নাম্বার দাও", "error"); return; }
    if (mode === "signup" && !name.trim()) { showMessage("তোমার নাম লিখো", "error"); return; }
    if (password.length < 6) { showMessage("Password কমপক্ষে 6 অক্ষরের হতে হবে", "error"); return; }

    setLoading(true);
    try {
      if (mode === "signup" && !parsed.phone) {
        // EMAIL signup -> send a code to the inbox first
        const { error } = await supabase.auth.signInWithOtp({
          email: cleanEmail,
          options: { shouldCreateUser: true, data: { full_name: name.trim() } },
        });
        if (error) throw error;
        setOtpCode("");
        setOtpStep(true);
        showMessage(cleanEmail + " এ কোড পাঠানো হয়েছে। Inbox/Spam দেখো।", "success");
        return;
      }

      if (mode === "signup") {
        // MOBILE NUMBER signup -> no OTP, account is created directly
        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail, password, options: { data: { full_name: name.trim(), ...(parsed.phone ? { phone: parsed.phone } : {}) } },
        });
        if (error) throw error;
        if (data.session) {
          showMessage("Account তৈরি হয়েছে!", "success");
        } else {
          showMessage("Gmail থেকে Verification Link দিয়ে Email Verify করো।", "success");
          setMode("login");
          setPassword("");
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email: cleanEmail, password });
        if (error) throw error;
      }
    } catch (error) {
      showMessage(error.message, "error");
    } finally {
      setLoading(false);
    }
  };

  const verifyEmailOtp = async () => {
    const token = otpCode.trim();
    const mail = email.trim().toLowerCase();
    if (token.length < 6) { showMessage("Email এ আসা কোডটি লেখো", "error"); return; }

    setLoading(true);
    try {
      let res = await supabase.auth.verifyOtp({ email: mail, token, type: "email" });
      if (res.error) res = await supabase.auth.verifyOtp({ email: mail, token, type: "signup" });
      if (res.error) throw res.error;

      // email is verified and the user is signed in -> now save the password
      const { error: pwError } = await supabase.auth.updateUser({
        password,
        data: { full_name: name.trim() },
      });
      if (pwError) throw pwError;

      setOtpStep(false);
      setOtpCode("");
      setPassword("");
      showMessage("Email Verify হয়েছে! Account তৈরি হয়েছে।", "success");
    } catch (error) {
      showMessage("Verify হয়নি: " + error.message, "error");
    } finally {
      setLoading(false);
    }
  };

  const resendEmailOtp = async () => {
    setLoading(true);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: email.trim().toLowerCase(),
        options: { shouldCreateUser: true, data: { full_name: name.trim() } },
      });
      if (error) throw error;
      showMessage("নতুন কোড পাঠানো হয়েছে।", "success");
    } catch (error) {
      showMessage(error.message, "error");
    } finally {
      setLoading(false);
    }
  };

  const sendResetLink = async () => {
    const parsed = toLoginEmail(email);
    if (!parsed || parsed.phone) {
      showMessage("Password Reset শুধু Email দিয়ে খোলা অ্যাকাউন্টে কাজ করে।", "error");
      return;
    }
    setLoading(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(parsed.email, {
        redirectTo: Platform.OS === "web" && typeof window !== "undefined" ? window.location.origin : undefined,
      });
      if (error) throw error;
      showMessage("Reset লিংক পাঠানো হয়েছে। Inbox/Spam দেখো।", "success");
    } catch (error) {
      showMessage(error.message, "error");
    } finally {
      setLoading(false);
    }
  };

  const saveRecoveryPassword = async () => {
    if (recoveryPw.length < 6) { showMessage("Password কমপক্ষে 6 অক্ষরের হতে হবে", "error"); return; }
    if (recoveryPw !== recoveryPw2) { showMessage("দুটি Password মিলছে না", "error"); return; }
    setLoading(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: recoveryPw });
      if (error) throw error;
      setRecovery(false);
      setRecoveryPw("");
      setRecoveryPw2("");
      showMessage("নতুন Password সেট হয়েছে!", "success");
      if (Platform.OS === "web" && typeof window !== "undefined") window.history.replaceState({}, "", window.location.pathname);
    } catch (error) {
      showMessage(error.message, "error");
    } finally {
      setLoading(false);
    }
  };

  const deleteAccount = async () => {
    if (delText.trim().toUpperCase() !== "DELETE") { showMessage("নিশ্চিত করতে DELETE লেখো", "error"); return; }
    setLoading(true);
    try {
      const { error } = await supabase.rpc("delete_my_account");
      if (error) throw error;
      setShowDelete(false);
      setDelText("");
      await supabase.auth.signOut();
      showMessage("তোমার অ্যাকাউন্ট মুছে ফেলা হয়েছে।", "success");
    } catch (error) {
      showMessage("Account মুছা যায়নি: " + error.message, "error");
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    setLoading(true);
    try {
      const { error } = await supabase.auth.signOut();
      if (error) throw error;
    } catch (error) {
      showMessage(error.message, "error");
    } finally {
      setLoading(false);
    }
  };

  // ---------- MEDIA ----------
  const pickImage = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) { showMessage("Photo select করতে Gallery permission দিতে হবে", "error"); return; }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"], allowsEditing: false, quality: 0.8, allowsMultipleSelection: true, selectionLimit: 10,
      });
      if (!result.canceled && result.assets?.length) {
        setSelectedImages((prev) => [...prev, ...result.assets].slice(0, 10));
        setSelectedVideo(null);
        setPostBg(null);
        setPollDraft(null);
      }
    } catch (error) {
      showMessage("ছবি নির্বাচন করা যায়নি: " + error.message, "error");
    }
  };

  const pickVideo = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) { showMessage("Video select করতে Gallery permission দিতে হবে", "error"); return; }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["videos"], allowsEditing: false, quality: 1, videoMaxDuration: 60,
      });
      if (!result.canceled && result.assets?.length) {
        const asset = result.assets[0];
        if (asset.fileSize && asset.fileSize > MAX_VIDEO_MB * 1024 * 1024) {
          showMessage("Video " + MAX_VIDEO_MB + "MB এর বেশি হতে পারবে না", "error");
          return;
        }
        setSelectedVideo(asset);
        setSelectedImages([]);
        setPostBg(null);
        setPollDraft(null);
      }
    } catch (error) {
      showMessage("Video নির্বাচন করা যায়নি: " + error.message, "error");
    }
  };

  const uploadChatMedia = async (asset, type, folder) => {
    try {
      const response = await fetch(asset.uri);
      const arrayBuffer = await response.arrayBuffer();
      const defaultMime = type === "video" ? "video/mp4" : type === "audio" ? "audio/mp4" : type === "image" ? "image/jpeg" : "application/octet-stream";
      const mime = asset.mimeType || defaultMime;
      const extension =
        (asset.fileName && asset.fileName.split(".").pop().toLowerCase()) ||
        (mime.split("/")[1] || "bin").split(";")[0];
      const filePath = `${me}/${folder}/${Date.now()}.${extension}`;
      const { error } = await supabase.storage
        .from(CHAT_BUCKET)
        .upload(filePath, arrayBuffer, { contentType: mime, upsert: false });
      if (error) throw error;
      return "chat:" + filePath;
    } catch (e) {
      if (/bucket|not found/i.test(e.message || "")) {
        showMessage("চ্যাটের প্রাইভেট স্টোরেজ এখনো সেট করা নেই, তাই ফাইলটা পাবলিক বাকেটে গেছে। SQL চালিয়ে chat-media বাকেট বানাও।", "error");
        return uploadMedia(asset, type);
      }
      throw e;
    }
  };

  const uploadMedia = async (asset, type) => {
    const response = await fetch(asset.uri);
    const arrayBuffer = await response.arrayBuffer();
    const defaultMime = type === "video" ? "video/mp4" : "image/jpeg";
    const mime = asset.mimeType || defaultMime;
    const extension =
      asset.fileName?.split(".").pop()?.toLowerCase() ||
      mime.split("/")[1] ||
      (type === "video" ? "mp4" : "jpg");
    const filePath = `${me}/${Date.now()}.${extension}`;

    const { error } = await supabase.storage
      .from(BUCKET)
      .upload(filePath, arrayBuffer, { contentType: mime, upsert: false });
    if (error) throw error;

    const { data } = supabase.storage.from(BUCKET).getPublicUrl(filePath);
    return data.publicUrl;
  };

  // ---------- PROFILE ----------
  const openProfile = (uid) => {
    setViewUserId(uid === me ? null : uid);
    setProfileTab("posts");
    setFollowList(null);
    setEditDetails(false);
    setActiveTab("menu");
  };

  const changePhoto = async (kind) => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) { showMessage("Gallery permission দিতে হবে", "error"); return; }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: kind === "avatar" ? [1, 1] : [16, 6],
        quality: 0.8,
      });
      if (result.canceled || !result.assets?.length) return;

      setProfileBusy(true);
      const url = await uploadMedia(result.assets[0], "image");

      const { data: saved, error } = await supabase
        .from("profiles")
        .upsert(
          { id: me, name: userName, ...(kind === "avatar" ? { avatar_url: url } : { cover_url: url }) },
          { onConflict: "id" }
        )
        .select();
      if (error) throw error;
      if (!saved || saved.length === 0) {
        throw new Error("Supabase এ save হয়নি (RLS policy বা column সমস্যা)");
      }

      setProfiles((prev) => {
        const rest = prev.filter((x) => x.id !== me);
        return [...rest, saved[0]];
      });
      await fetchProfiles();
      showMessage(kind === "avatar" ? "Profile photo বদলানো হয়েছে!" : "Cover photo বদলানো হয়েছে!", "success");
    } catch (error) {
      showMessage("ছবি বদলানো যায়নি: " + error.message, "error");
    } finally {
      setProfileBusy(false);
    }
  };

  const saveBio = async () => {
    if (bioText.trim() === myBio) return;
    const { error } = await supabase.from("profiles").update({ bio: bioText.trim() }).eq("id", me);
    if (error) showMessage("Bio save হয়নি: " + error.message, "error");
    else fetchProfiles();
  };

  const saveDetails = async () => {
    setProfileBusy(true);
    try {
      const payload = { id: me, name: userName };
      [...DETAIL_FIELDS, ...CONTACT_FIELDS].forEach((f) => {
        payload[f.key] = (draft[f.key] || "").trim() || null;
      });
      const { data: saved, error } = await supabase
        .from("profiles").upsert(payload, { onConflict: "id" }).select();
      if (error) throw error;
      if (!saved || saved.length === 0) throw new Error("Supabase এ save হয়নি");
      setProfiles((prev) => [...prev.filter((x) => x.id !== me), saved[0]]);
      setEditDetails(false);
      fetchProfiles();
      showMessage("তোমার তথ্য save হয়েছে!", "success");
    } catch (error) {
      showMessage("Save করা যায়নি: " + error.message, "error");
    } finally {
      setProfileBusy(false);
    }
  };

  // ---------- STORIES ----------
  const curGroup = viewer ? storyGroups[viewer.gi] : null;
  const curStory = curGroup ? curGroup.list[viewer.si] : null;
  const sViews = curStory ? storyViews.filter((v) => v.story_id === curStory.id) : [];
  const sReacts = curStory ? storyReacts.filter((r) => r.story_id === curStory.id) : [];
  const myStoryReact = curStory
    ? storyReacts.find((r) => r.story_id === curStory.id && r.user_id === me)
    : null;
  pausedRef.current = storyPaused || showViewers;

  const openStory = (uid) => {
    const gi = storyGroups.findIndex((g) => g.uid === uid);
    if (gi < 0) return;
    const firstUnseen = storyGroups[gi].list.findIndex((st) => !viewed[st.id]);
    setViewer({ gi, si: firstUnseen >= 0 ? firstUnseen : 0 });
  };
  const closeStory = () => { setViewer(null); setShowViewers(false); setStoryReply(""); setStoryPaused(false); };
  const nextStory = () =>
    setViewer((v) => {
      if (!v) return v;
      const g = storyGroups[v.gi];
      if (g && v.si < g.list.length - 1) return { gi: v.gi, si: v.si + 1 };
      if (v.gi < storyGroups.length - 1) return { gi: v.gi + 1, si: 0 };
      return null;
    });
  const prevStory = () =>
    setViewer((v) => {
      if (!v) return v;
      if (v.si > 0) return { gi: v.gi, si: v.si - 1 };
      if (v.gi > 0) return { gi: v.gi - 1, si: 0 };
      return { gi: v.gi, si: 0 };
    });

  // auto-advance timer + progress bar (pauses while typing a reply / viewing the viewers list)
  useEffect(() => {
    if (!viewer || !curStory) return;
    setViewed((prev) => (prev[curStory.id] ? prev : { ...prev, [curStory.id]: true }));

    if (curStory.user_id !== me) {
      // tell the owner that I viewed this story
      if (!viewLogged.current[curStory.id]) {
        viewLogged.current[curStory.id] = true;
        supabase.from("story_views")
          .insert({ story_id: curStory.id, viewer_id: me })
          .then(() => {}, () => {});
      }
    } else {
      fetchStoryExtras();
    }

    setStoryProgress(0);
    let elapsed = 0;
    const t = setInterval(() => {
      if (pausedRef.current) return;
      elapsed += 60;
      const pr = elapsed / STORY_MS;
      if (pr >= 1) { clearInterval(t); nextStory(); } else setStoryProgress(pr);
    }, 60);
    return () => clearInterval(t);
  }, [viewer?.gi, viewer?.si, curStory?.id]);

  const toastStory = (text) => {
    setStoryToast(text);
    setTimeout(() => setStoryToast(""), 1600);
  };

  const reactToStory = async (emoji) => {
    if (!curStory || !me) return;
    const sid = curStory.id;
    const mineR = storyReacts.find((r) => r.story_id === sid && r.user_id === me);
    const removing = !!mineR && mineR.emoji === emoji;

    setStoryReacts((prev) => {
      const rest = prev.filter((r) => !(r.story_id === sid && r.user_id === me));
      return removing ? rest : [...rest, { story_id: sid, user_id: me, emoji }];
    });
    if (!removing) {
      setFlyEmoji(emoji);
      setTimeout(() => setFlyEmoji(null), 900);
    }

    try {
      if (removing) {
        const { error } = await supabase.from("story_reactions").delete()
          .eq("story_id", sid).eq("user_id", me);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("story_reactions")
          .upsert({ story_id: sid, user_id: me, emoji }, { onConflict: "story_id,user_id" });
        if (error) throw error;
      }
    } catch (error) {
      toastStory("React দেওয়া যায়নি: " + error.message);
      fetchStoryExtras();
    }
  };

  // reply goes to the owner's Messenger inbox (same as Facebook)
  const sendStoryReply = async () => {
    const text = storyReply.trim();
    if (!text || !curStory || !me) return;
    try {
      const { data, error } = await supabase
        .from("messages")
        .insert({
          sender_id: me,
          receiver_id: curStory.user_id,
          read: false,
          content: "↩ Replied to your story: " + text,
        })
        .select()
        .single();
      if (error) throw error;
      addMessage(data);
      setStoryReply("");
      setStoryPaused(false);
      toastStory("Reply পাঠানো হয়েছে ✅");
    } catch (error) {
      toastStory("Reply যায়নি: " + error.message);
    }
  };

  const resetStoryDraft = () => setSDraft({ mode: null, asset: null, text: "", bg: STORY_BGS[0] });

  const pickStoryMedia = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) { showMessage("Gallery permission দিতে হবে", "error"); return; }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images", "videos"], allowsEditing: false, quality: 0.8, videoMaxDuration: 30,
      });
      if (result.canceled || !result.assets?.length) return;
      const a = result.assets[0];
      if (a.fileSize && a.fileSize > MAX_VIDEO_MB * 1024 * 1024) {
        showMessage("ফাইল " + MAX_VIDEO_MB + "MB এর বেশি হতে পারবে না", "error");
        return;
      }
      setSDraft((d) => ({ ...d, mode: a.type === "video" ? "video" : "photo", asset: a }));
    } catch (error) {
      showMessage("Story মিডিয়া নেওয়া যায়নি: " + error.message, "error");
    }
  };

  const shareStory = async () => {
    const d = sDraft;
    if (d.mode === "text" && !d.text.trim()) { showMessage("Story তে কিছু লিখো", "error"); return; }
    if (d.mode !== "text" && !d.asset) { showMessage("ছবি বা ভিডিও বেছে নাও", "error"); return; }

    setLoading(true);
    try {
      let image_url = null;
      let video_url = null;
      if (d.mode === "photo") image_url = await uploadMedia(d.asset, "image");
      if (d.mode === "video") video_url = await uploadMedia(d.asset, "video");

      const { data, error } = await supabase
        .from("stories")
        .insert({
          user_id: me,
          user_name: userName,
          image_url,
          video_url,
          text_content: d.mode === "text" ? d.text.trim() : null,
          bg_color: d.mode === "text" ? d.bg : null,
        })
        .select()
        .single();
      if (error) throw error;

      setStories((prev) => [...prev, data]);
      setCreating(false);
      resetStoryDraft();
      showMessage("তোমার Story শেয়ার হয়েছে!", "success");
    } catch (error) {
      showMessage("Story দেওয়া যায়নি: " + error.message, "error");
    } finally {
      setLoading(false);
    }
  };

  const deleteStory = async (id) => {
    closeStory();
    try {
      const { error } = await supabase.from("stories").delete().eq("id", id).eq("user_id", me);
      if (error) throw error;
      setStories((prev) => prev.filter((st) => st.id !== id));
    } catch (error) {
      showMessage("Story মুছা যায়নি: " + error.message, "error");
    }
  };

  const toggleFollow = async (targetId) => {
    if (!me || targetId === me) return;
    const already = follows.some((f) => f.follower_id === me && f.following_id === targetId);

    setFollows((prev) =>
      already
        ? prev.filter((f) => !(f.follower_id === me && f.following_id === targetId))
        : [...prev, { follower_id: me, following_id: targetId }]
    );

    try {
      if (already) {
        const { error } = await supabase.from("follows").delete()
          .eq("follower_id", me).eq("following_id", targetId);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("follows")
          .insert({ follower_id: me, following_id: targetId });
        if (error) throw error;
      }
    } catch (error) {
      showMessage("Follow করা যায়নি: " + error.message, "error");
      fetchFollows();
    }
  };

  // ---------- POSTS ----------
  const resetPostDraft = () => {
    setMentionsDraft([]);
    setPostText("");
    setSelectedImages([]);
    setSelectedVideo(null);
    setPostFeeling(null);
    setPostBg(null);
    setShowFeelings(false);
    setPollDraft(null);
    setTaggedDraft([]);
    setShowTagPicker(false);
    setPostLocation("");
    setShowLocation(false);
    setPostLayout("classic");
  };

  const createPost = async () => {
    if (!postText.trim() && selectedImages.length === 0 && !selectedVideo) {
      showMessage("কিছু লিখো অথবা ছবি/ভিডিও নির্বাচন করো", "error");
      return;
    }
    if (!me) return;

    const pollOpts = pollDraft ? pollDraft.map((x) => x.trim()).filter(Boolean) : null;
    if (pollDraft) {
      if (!postText.trim()) { showMessage("Poll এর প্রশ্নটা লিখো", "error"); return; }
      if (pollOpts.length < 2) { showMessage("কমপক্ষে ২টা অপশন দাও", "error"); return; }
    }

    setLoading(true);
    try {
      const urls = [];
      for (const a of selectedImages) urls.push(a.remote ? a.uri : await uploadMedia(a, "image"));
      let videoUrl = null;
      if (selectedVideo) videoUrl = await uploadMedia(selectedVideo, "video");

      const { data, error } = await supabase
        .from("posts")
        .insert({
          user_id: me, user_name: userName, content: postText.trim(),
          image_url: urls[0] || null, video_url: videoUrl,
          privacy: postPrivacy,
          mentions: mentionsDraft.filter((m) => postText.includes("@" + m.name)),
          ...(urls.length > 1 ? { image_urls: urls } : {}),
          ...(postFeeling ? { feeling: postFeeling } : {}),
          ...(pollOpts ? { poll: { options: pollOpts } } : {}),
          ...(taggedDraft.length ? { tagged: taggedDraft } : {}),
          ...(postLocation.trim() ? { location: postLocation.trim() } : {}),
          ...(urls.length > 1 && postLayout !== "classic" ? { photo_layout: postLayout } : {}),
          ...(postBg && !urls.length && !videoUrl && postText.trim() ? { bg_color: postBg } : {}),
        })
        .select()
        .single();
      if (error) throw error;

      setPosts((previous) => [data, ...previous]);
      resetPostDraft();
      setShowPostModal(false);
      showMessage("তোমার Post Publish হয়েছে!", "success");
    } catch (error) {
      showMessage("Post করা যায়নি: " + error.message, "error");
    } finally {
      setLoading(false);
    }
  };

  const deletePost = async (postId) => {
    setMenuPostId(null);
    try {
      const { error } = await supabase.from("posts").delete().eq("id", postId).eq("user_id", me);
      if (error) throw error;
      setPosts((previous) => previous.filter((p) => p.id !== postId));
      showMessage("Post মুছে ফেলা হয়েছে", "success");
    } catch (error) {
      showMessage("Post মুছা যায়নি: " + error.message, "error");
    }
  };

  // ---------- SEARCH / SHARE / SAVE / BLOCK / REPORT / FRIENDS ----------
  const openSearch = (q) => {
    setSearchText(q || "");
    setSearchTab(q && q.startsWith("#") ? "posts" : "people");
    setShowSearch(true);
  };

  const renderRich = (text, mentions, baseStyle) => {
    if (!text) return null;
    const names = (mentions || []).map((m) => m.name).filter(Boolean);
    const pattern = names.length
      ? "(" + names.map((n) => "@" + escapeRe(n)).join("|") + "|#[^\\s#@]+)"
      : "(#[^\\s#@]+)";
    const parts = text.split(new RegExp(pattern, "g"));
    return (
      <Text style={baseStyle}>
        {parts.map((part, i) => {
          if (part.startsWith("#")) {
            return <Text key={i} style={styles.richLink} onPress={() => openSearch(part)}>{part}</Text>;
          }
          if (part.startsWith("@")) {
            const m = (mentions || []).find((x) => "@" + x.name === part);
            if (m) return <Text key={i} style={styles.richLink} onPress={() => openProfile(m.id)}>{part}</Text>;
          }
          return part;
        })}
      </Text>
    );
  };

  // search results
  const sq = searchText.trim().toLowerCase();
  const sqPlain = sq.replace(/^#/, "");
  const searchPeople = sq
    ? profiles.filter((p) => p.id !== me && !blocks.includes(p.id) && (p.name || "").toLowerCase().includes(sqPlain))
    : [];
  const searchPosts = sq
    ? visiblePosts.filter((p) => (p.content || "").toLowerCase().includes(sq))
    : [];

  // @mention suggestions while typing a post
  const mentionMatch = postText.match(/@([^\s@]*)$/);
  const mentionSuggestions = mentionMatch
    ? profiles
        .filter((p) => p.id !== me && !blocks.includes(p.id) && (p.name || "").toLowerCase().includes(mentionMatch[1].toLowerCase()))
        .slice(0, 5)
    : [];
  const pickMention = (person) => {
    setPostText((t) => t.replace(/@([^\s@]*)$/, "@" + person.name + " "));
    setMentionsDraft((prev) => [...prev.filter((m) => m.id !== person.id), { id: person.id, name: person.name }]);
  };

  const sharePost = async () => {
    const t = shareTarget;
    if (!t || !me) return;
    const targetId = t.shared_post_id ? t.shared_post_id : t.id; // share the original post
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from("posts")
        .insert({ user_id: me, user_name: userName, content: shareCaption.trim(), shared_post_id: String(targetId), privacy: "public" })
        .select()
        .single();
      if (error) throw error;
      setPosts((previous) => [data, ...previous]);
      setShareTarget(null);
      setShareCaption("");
      showMessage("Post তোমার প্রোফাইলে শেয়ার হয়েছে!", "success");
    } catch (error) {
      showMessage("Share করা যায়নি: " + error.message, "error");
    } finally {
      setLoading(false);
    }
  };

  const startEditPost = (post) => {
    setMenuPostId(null);
    setEditingPost({ id: post.id, text: post.content || "" });
  };

  const saveEditPost = async () => {
    const e = editingPost;
    if (!e) return;
    const text = e.text.trim();
    const orig = postById(e.id);
    if (!text && !orig?.image_url && !orig?.video_url && !orig?.shared_post_id) {
      showMessage("লেখা খালি রাখা যাবে না", "error");
      return;
    }
    try {
      const editedAt = new Date().toISOString();
      const { error } = await supabase
        .from("posts").update({ content: text, edited_at: editedAt }).eq("id", e.id).eq("user_id", me);
      if (error) throw error;
      setPosts((prev) => prev.map((x) => (x.id === e.id ? { ...x, content: text, edited_at: editedAt } : x)));
      setEditingPost(null);
    } catch (error) {
      showMessage("Edit করা যায়নি: " + error.message, "error");
    }
  };

  const changePostPrivacy = async (post) => {
    setMenuPostId(null);
    const next = PRIVACY_ORDER[(PRIVACY_ORDER.indexOf(post.privacy || "public") + 1) % PRIVACY_ORDER.length];
    try {
      const { error } = await supabase.from("posts").update({ privacy: next }).eq("id", post.id).eq("user_id", me);
      if (error) throw error;
      setPosts((prev) => prev.map((x) => (x.id === post.id ? { ...x, privacy: next } : x)));
      showMessage("Privacy: " + PRIVACY[next].label, "success");
    } catch (error) {
      showMessage("Privacy বদলানো যায়নি: " + error.message, "error");
    }
  };

  const toggleSave = async (post) => {
    setMenuPostId(null);
    const id = String(post.id);
    const has = saved.includes(id);
    setSaved((prev) => (has ? prev.filter((x) => x !== id) : [...prev, id]));
    try {
      const { error } = has
        ? await supabase.from("saved_posts").delete().eq("user_id", me).eq("post_id", id)
        : await supabase.from("saved_posts").insert({ user_id: me, post_id: id });
      if (error) throw error;
      showMessage(has ? "Saved থেকে সরানো হয়েছে" : "Post Save হয়েছে 🔖", "success");
    } catch (error) {
      showMessage("Save করা যায়নি: " + error.message, "error");
      fetchExtras();
    }
  };

  const blockUser = async (uid) => {
    setMenuPostId(null);
    try {
      const { error } = await supabase.from("blocks").insert({ blocker_id: me, blocked_id: uid });
      if (error) throw error;
      setBlocks((prev) => [...prev, uid]);
      if (viewUserId === uid) setViewUserId(null);
      showMessage("ব্লক করা হয়েছে। তার পোস্ট আর দেখা যাবে না।", "success");
    } catch (error) {
      showMessage("Block করা যায়নি: " + error.message, "error");
    }
  };

  const unblockUser = async (uid) => {
    try {
      const { error } = await supabase.from("blocks").delete().eq("blocker_id", me).eq("blocked_id", uid);
      if (error) throw error;
      setBlocks((prev) => prev.filter((x) => x !== uid));
    } catch (error) {
      showMessage("Unblock করা যায়নি: " + error.message, "error");
    }
  };

  const submitReport = async (reason) => {
    const t = reportTarget;
    if (!t) return;
    setReportTarget(null);
    try {
      const { error } = await supabase
        .from("reports")
        .insert({ reporter_id: me, target_type: t.type, target_id: String(t.id), reason });
      if (error) throw error;
      showMessage("Report পাঠানো হয়েছে। ধন্যবাদ!", "success");
    } catch (error) {
      showMessage("Report পাঠানো যায়নি: " + error.message, "error");
    }
  };

  // FRIEND REQUESTS
  const sendFriendReq = async (uid) => {
    try {
      const { data, error } = await supabase
        .from("friend_requests")
        .insert({ sender_id: me, receiver_id: uid, status: "pending" })
        .select("id,sender_id,receiver_id,status")
        .single();
      if (error) throw error;
      setFriendReqs((prev) => [...prev, data]);
    } catch (error) {
      showMessage("Request পাঠানো যায়নি: " + error.message, "error");
    }
  };

  const acceptFriend = async (row) => {
    try {
      const { error } = await supabase.from("friend_requests").update({ status: "accepted" }).eq("id", row.id);
      if (error) throw error;
      setFriendReqs((prev) => prev.map((x) => (x.id === row.id ? { ...x, status: "accepted" } : x)));
      showMessage("এখন তোমরা বন্ধু! 🎉", "success");
    } catch (error) {
      showMessage("Accept করা যায়নি: " + error.message, "error");
    }
  };

  const removeFriendRow = async (row) => {
    try {
      const { error } = await supabase.from("friend_requests").delete().eq("id", row.id);
      if (error) throw error;
      setFriendReqs((prev) => prev.filter((x) => x.id !== row.id));
    } catch (error) {
      showMessage("সম্পন্ন করা যায়নি: " + error.message, "error");
    }
  };

  // COMMENTS: likes, delete
  const fetchCommentLikes = async (ids) => {
    if (!ids.length) return;
    const { data, error } = await supabase.from("comment_likes").select("comment_id,user_id").in("comment_id", ids);
    if (error) { console.log("Comment likes error:", error.message); return; }
    setCommentLikes((prev) => [
      ...prev.filter((x) => !ids.includes(x.comment_id)),
      ...(data || []).map((x) => ({ comment_id: String(x.comment_id), user_id: x.user_id })),
    ]);
  };

  const toggleCommentLike = async (c) => {
    const cid = String(c.id);
    const has = commentLikes.some((x) => x.comment_id === cid && x.user_id === me);
    setCommentLikes((prev) =>
      has ? prev.filter((x) => !(x.comment_id === cid && x.user_id === me)) : [...prev, { comment_id: cid, user_id: me }]
    );
    try {
      const { error } = has
        ? await supabase.from("comment_likes").delete().eq("comment_id", cid).eq("user_id", me)
        : await supabase.from("comment_likes").insert({ comment_id: cid, user_id: me });
      if (error) throw error;
    } catch (error) {
      showMessage("Like দেওয়া যায়নি: " + error.message, "error");
    }
  };

  const deleteComment = async (c) => {
    try {
      const { error } = await supabase.from("comments").delete().eq("id", c.id).eq("user_id", me);
      if (error) throw error;
      setComments((prev) => ({
        ...prev,
        [c.post_id]: (prev[c.post_id] || []).filter((x) => x.id !== c.id && String(x.parent_id) !== String(c.id)),
      }));
      setCommentCounts((prev) => ({ ...prev, [c.post_id]: Math.max(0, (prev[c.post_id] || 0) - 1) }));
    } catch (error) {
      showMessage("Comment মুছা যায়নি: " + error.message, "error");
    }
  };

  const reactToPost = async (postId, reaction) => {
    if (!me) return;
    setPickerPostId(null);

    const current = likes[postId];
    const removing = current === reaction;

    setLikes((previous) => {
      const next = { ...previous };
      if (removing) delete next[postId];
      else next[postId] = reaction;
      return next;
    });

    setLikeCounts((previous) => ({
      ...previous,
      [postId]: Math.max(0, (previous[postId] || 0) + (removing ? -1 : current ? 0 : 1)),
    }));

    setLikeRows((previous) => {
      const rest = previous.filter((r) => !(r.post_id === postId && r.user_id === me));
      return removing ? rest : [...rest, { post_id: postId, user_id: me, reaction }];
    });

    setReactionStats((previous) => {
      const stats = { ...(previous[postId] || {}) };
      if (current) stats[current] = Math.max(0, (stats[current] || 0) - 1);
      if (!removing) stats[reaction] = (stats[reaction] || 0) + 1;
      return { ...previous, [postId]: stats };
    });

    try {
      if (current) {
        const { error } = await supabase.from("likes").delete().eq("post_id", postId).eq("user_id", me);
        if (error) throw error;
      }
      if (!removing) {
        const { error } = await supabase.from("likes").insert({ post_id: postId, user_id: me, reaction });
        if (error) throw error;
      }
    } catch (error) {
      showMessage("Reaction দেওয়া যায়নি: " + error.message, "error");
      fetchPosts();
    }
  };

  const toggleLike = (postId) => reactToPost(postId, likes[postId] || "like");

  const loadComments = async (postId) => {
    try {
      const { data, error } = await supabase
        .from("comments").select("*").eq("post_id", postId).order("created_at", { ascending: true });
      if (error) throw error;
      setComments((previous) => ({ ...previous, [postId]: data || [] }));
      fetchCommentLikes((data || []).map((c) => String(c.id)));
    } catch (error) {
      showMessage("Comment load হয়নি: " + error.message, "error");
    }
  };

  const toggleComments = async (postId) => {
    const isOpen = !!expandedComments[postId];
    setExpandedComments((previous) => ({ ...previous, [postId]: !isOpen }));
    if (!isOpen) await loadComments(postId);
  };

  const addComment = async (postId) => {
    const content = commentInputs[postId]?.trim();
    if (!content) { showMessage("Comment লিখো", "error"); return; }

    setCommentLoading((previous) => ({ ...previous, [postId]: true }));
    try {
      const { error } = await supabase
        .from("comments")
        .insert({
          post_id: postId, user_id: me, user_name: userName, content,
          parent_id: replyTo && replyTo.postId === postId ? String(replyTo.commentId) : null,
        });
      if (error) throw error;

      setCommentInputs((previous) => ({ ...previous, [postId]: "" }));
      setReplyTo(null);
      await loadComments(postId);
      setCommentCounts((previous) => ({ ...previous, [postId]: (previous[postId] || 0) + 1 }));
    } catch (error) {
      showMessage("Comment করা যায়নি: " + error.message, "error");
    } finally {
      setCommentLoading((previous) => ({ ...previous, [postId]: false }));
    }
  };

  // ---------- MESSENGER ----------
  const addMessage = (message) => {
    setAllMessages((previous) =>
      previous.some((m) => m.id === message.id) ? previous : [...previous, message]
    );
  };

  const markRead = (otherId) => {
    const hasUnread = allMessages.some((m) => m.sender_id === otherId && m.receiver_id === me && !m.read);
    if (!hasUnread) return;

    setAllMessages((previous) =>
      previous.map((m) => (m.sender_id === otherId && m.receiver_id === me ? { ...m, read: true } : m))
    );
    supabase.from("messages").update({ read: true })
      .eq("sender_id", otherId).eq("receiver_id", me).eq("read", false)
      .then(({ error }) => { if (error) console.log("markRead error:", error.message); });
  };

  const openChat = (user) => {
    setGroupChat(null);
    setChatUser(user);
    setShowMessenger(true);
    markRead(user.id);
  };

  // ---------- AUDIO / VIDEO CALLS (WebRTC, works in web browsers) ----------
  const [call, setCall] = useState(null);
  const [incoming, setIncoming] = useState(null);
  const [localStream, setLocalStream] = useState(null);
  const [remoteStream, setRemoteStream] = useState(null);
  const [callSecs, setCallSecs] = useState(0);
  const [muted, setMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [facing, setFacing] = useState("user");
  const [speakerOn, setSpeakerOn] = useState(false);
  const callRef = useRef(null);
  const wakeRef = useRef(null);
  const incomingRef = useRef(null);
  const pcRef = useRef(null);
  const localRef = useRef(null);
  const roomRef = useRef(null);
  const pendingIce = useRef([]);
  const ringTimer = useRef(null);
  const connectedAt = useRef(0);

  const updateCall = (c) => { callRef.current = c; setCall(c); };
  const mediaErrorText = (e) => {
    const n = e && e.name;
    if (n === "NotAllowedError" || n === "SecurityError")
      return "ব্রাউজারে Microphone/Camera Block করা আছে। ঠিকানার পাশের 🔒 চিহ্নে চেপে Allow করো, তারপর পেজ রিফ্রেশ দাও।";
    if (n === "NotReadableError")
      return "Mic/Camera অন্য কোনো অ্যাপ ব্যবহার করছে। সেটা বন্ধ করে আবার চেষ্টা করো।";
    return "Camera/Mic চালু করা যায়নি: " + ((e && e.message) || "");
  };

  // tries camera+mic, then mic only, then nothing (listen/watch only) when devices are missing
  const getLocalMedia = async (kind) => {
    const md = navigator.mediaDevices;
    try {
      return await md.getUserMedia({ audio: true, video: kind === "video" ? { facingMode: "user" } : false });
    } catch (e1) {
      if (kind === "video") {
        try {
          const s = await md.getUserMedia({ audio: true, video: false });
          showMessage("ক্যামেরা পাওয়া যায়নি, শুধু আওয়াজ চলবে");
          return s;
        } catch (e2) {}
      }
      if (e1 && ["NotFoundError", "OverconstrainedError", "NotReadableError"].includes(e1.name)) {
        showMessage("মাইক/ক্যামেরা পাওয়া যায়নি। তুমি শুধু অন্য জনকে দেখতে/শুনতে পারবে।");
        return null;
      }
      throw e1;
    }
  };

  const holdScreen = async () => {
    try {
      if (typeof navigator !== "undefined" && navigator.wakeLock) {
        wakeRef.current = await navigator.wakeLock.request("screen");
      }
    } catch (e) {}
  };

  const teardownCall = () => {
    try { if (wakeRef.current) wakeRef.current.release(); } catch (e) {}
    wakeRef.current = null;
    clearTimeout(ringTimer.current);
    try { if (pcRef.current) pcRef.current.close(); } catch (e) {}
    pcRef.current = null;
    if (localRef.current) localRef.current.getTracks().forEach((t) => t.stop());
    localRef.current = null;
    if (roomRef.current) { supabase.removeChannel(roomRef.current); roomRef.current = null; }
    pendingIce.current = [];
    connectedAt.current = 0;
    setLocalStream(null); setRemoteStream(null); setMuted(false); setCamOff(false); setCallSecs(0);
    setFacing("user"); setSpeakerOn(false);
    callRef.current = null;
    setCall(null);
  };

  const sendInviteEvent = async (peerId, event, payload) => {
    try {
      const ch = supabase.channel("invite-" + peerId);
      await new Promise((resolve) => {
        ch.subscribe((st) => { if (st === "SUBSCRIBED") resolve(); });
        setTimeout(resolve, 3000);
      });
      await ch.send({ type: "broadcast", event, payload });
      setTimeout(() => supabase.removeChannel(ch), 1500);
    } catch (e) { console.log("invite send error", e); }
  };

  const logCall = async (c, secs) => {
    if (!c || c.role !== "caller") return;
    const icon = c.kind === "video" ? "📹" : "📞";
    const label = c.kind === "video" ? "video call" : "audio call";
    const text = secs > 0
      ? icon + " " + (c.kind === "video" ? "Video" : "Audio") + " call · " + Math.floor(secs / 60) + ":" + String(secs % 60).padStart(2, "0")
      : icon + " Missed " + label;
    const { data } = await supabase
      .from("messages")
      .insert({ sender_id: me, receiver_id: c.peerId, content: text, read: false })
      .select()
      .single();
    if (data) addMessage(data);
  };

  const finishCall = (notifyPeer) => {
    const c = callRef.current;
    if (!c) { teardownCall(); return; }
    const secs = connectedAt.current ? Math.round((Date.now() - connectedAt.current) / 1000) : 0;
    if (notifyPeer && roomRef.current) {
      try { roomRef.current.send({ type: "broadcast", event: "end", payload: {} }); } catch (e) {}
    }
    if (notifyPeer && c.status === "calling") sendInviteEvent(c.peerId, "cancel", { callId: c.callId });
    logCall(c, secs).catch(() => {});
    if (notifyPeer) setTimeout(teardownCall, 250);
    else teardownCall();
  };

  const flushIce = async () => {
    const pc = pcRef.current;
    if (!pc) return;
    for (const c of pendingIce.current) { try { await pc.addIceCandidate(c); } catch (e) {} }
    pendingIce.current = [];
  };

  const createPeer = (stream) => {
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    pc.onicecandidate = (e) => {
      if (e.candidate && roomRef.current) {
        roomRef.current.send({ type: "broadcast", event: "ice", payload: { c: e.candidate.toJSON() } });
      }
    };
    // a fresh MediaStream each time so the screen updates when the other side turns the camera on later
    pc.ontrack = (e) => setRemoteStream(new MediaStream(e.streams[0].getTracks()));
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "connected" && callRef.current && !connectedAt.current) {
        connectedAt.current = Date.now();
        updateCall({ ...callRef.current, status: "connected" });
      }
      if (pc.connectionState === "failed") {
        showMessage("কল সংযোগ হয়নি। দুজনের ইন্টারনেট দেখো (কিছু নেটওয়ার্কে TURN সার্ভার লাগে)।", "error");
        finishCall(true);
      }
    };
    if (stream) stream.getTracks().forEach((t) => pc.addTrack(t, stream));
    const hasA = !!stream && stream.getAudioTracks().length > 0;
    const hasV = !!stream && stream.getVideoTracks().length > 0;
    if (!hasA) pc.addTransceiver("audio", { direction: "recvonly" });
    if (callRef.current?.kind === "video" && !hasV) pc.addTransceiver("video", { direction: "recvonly" });
    pcRef.current = pc;
  };

  const joinRoom = async (peerId) => {
    const ch = supabase.channel("call-" + [me, peerId].sort().join("_"));
    ch.on("broadcast", { event: "accept" }, async () => {
      const pc = pcRef.current;
      if (!pc || !callRef.current) return;
      clearTimeout(ringTimer.current);
      updateCall({ ...callRef.current, status: "connecting" });
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      ch.send({ type: "broadcast", event: "offer", payload: { sdp: pc.localDescription } });
    });
    ch.on("broadcast", { event: "offer" }, async ({ payload }) => {
      const pc = pcRef.current;
      if (!pc) return;
      await pc.setRemoteDescription(payload.sdp);
      await flushIce();
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      ch.send({ type: "broadcast", event: "answer", payload: { sdp: pc.localDescription } });
    });
    ch.on("broadcast", { event: "answer" }, async ({ payload }) => {
      const pc = pcRef.current;
      if (!pc) return;
      await pc.setRemoteDescription(payload.sdp);
      await flushIce();
    });
    ch.on("broadcast", { event: "ice" }, async ({ payload }) => {
      const pc = pcRef.current;
      if (pc && pc.remoteDescription) { try { await pc.addIceCandidate(payload.c); } catch (e) {} }
      else pendingIce.current.push(payload.c);
    });
    ch.on("broadcast", { event: "end" }, () => finishCall(false));
    // the other person turned an audio call into a video call
    ch.on("broadcast", { event: "upgrade" }, () => {
      if (callRef.current) updateCall({ ...callRef.current, kind: "video" });
    });

    await new Promise((resolve) => {
      ch.subscribe((st) => { if (st === "SUBSCRIBED") resolve(); });
      setTimeout(resolve, 4000);
    });
    roomRef.current = ch;
  };

  const startCall = async (kind) => {
    if (!chatUser) return;
    if (Platform.OS !== "web" || typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      showMessage("Call এখন শুধু ওয়েব ব্রাউজারে (Chrome/Safari) কাজ করে", "error");
      return;
    }
    if (callRef.current || incomingRef.current) { showMessage("আরেকটি কল চলছে", "error"); return; }

    const peer = chatUser;
    const callId = String(Date.now());
    try {
      const stream = await getLocalMedia(kind);
      localRef.current = stream;
      setLocalStream(stream);
      updateCall({ peerId: peer.id, peerName: peer.name, kind, status: "calling", role: "caller", callId });
      holdScreen();
      await joinRoom(peer.id);
      createPeer(stream);
      await sendInviteEvent(peer.id, "invite", { from: me, name: userName, kind, callId });
      ringTimer.current = setTimeout(() => {
        if (callRef.current?.status === "calling") {
          showMessage("কেউ উত্তর দেয়নি");
          finishCall(true);
        }
      }, 45000);
    } catch (e) {
      teardownCall();
      showMessage(mediaErrorText(e), "error");
    }
  };

  const acceptCall = async () => {
    const inv = incomingRef.current;
    if (!inv) return;
    incomingRef.current = null;
    setIncoming(null);
    try {
      const stream = await getLocalMedia(inv.kind);
      localRef.current = stream;
      setLocalStream(stream);
      updateCall({ peerId: inv.from, peerName: inv.name, kind: inv.kind, status: "connecting", role: "callee", callId: inv.callId });
      holdScreen();
      await joinRoom(inv.from);
      createPeer(stream);
      roomRef.current.send({ type: "broadcast", event: "accept", payload: {} });
    } catch (e) {
      teardownCall();
      sendInviteEvent(inv.from, "reject", { callId: inv.callId });
      showMessage(mediaErrorText(e), "error");
    }
  };

  const declineCall = () => {
    const inv = incomingRef.current;
    incomingRef.current = null;
    setIncoming(null);
    if (inv) sendInviteEvent(inv.from, "reject", { callId: inv.callId });
  };

  const toggleMute = () => {
    const tr = localRef.current?.getAudioTracks()[0];
    if (tr) { tr.enabled = !tr.enabled; setMuted(!tr.enabled); }
  };

  // camera on in the middle of a call (audio -> video), or when it was missing at the start
  const startLocalVideo = async () => {
    const c = callRef.current;
    const pc = pcRef.current;
    if (!c || !pc) return;
    try {
      const ns = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing } }, audio: false });
      const track = ns.getVideoTracks()[0];
      let stream = localRef.current;
      if (!stream) { stream = new MediaStream(); localRef.current = stream; }
      stream.addTrack(track);
      pc.addTrack(track, stream);
      setLocalStream(new MediaStream(stream.getTracks()));
      setCamOff(false);
      if (c.kind !== "video") {
        updateCall({ ...c, kind: "video" });
        roomRef.current?.send({ type: "broadcast", event: "upgrade", payload: {} });
      }
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      roomRef.current?.send({ type: "broadcast", event: "offer", payload: { sdp: pc.localDescription } });
    } catch (e) {
      showMessage(mediaErrorText(e), "error");
    }
  };

  const toggleCam = async () => {
    const tr = localRef.current?.getVideoTracks()[0];
    if (!tr) { await startLocalVideo(); return; }
    tr.enabled = !tr.enabled;
    setCamOff(!tr.enabled);
  };

  const flipCamera = async () => {
    const pc = pcRef.current;
    const stream = localRef.current;
    const old = stream?.getVideoTracks()[0];
    if (!pc || !stream || !old) return;
    const next = facing === "user" ? "environment" : "user";
    old.stop();
    const swap = async (ns) => {
      const track = ns.getVideoTracks()[0];
      track.enabled = !camOff;
      const sender = pc.getSenders().find((s) => s.track === old) || pc.getSenders().find((s) => s.track && s.track.kind === "video");
      if (sender) await sender.replaceTrack(track);
      stream.removeTrack(old);
      stream.addTrack(track);
      setLocalStream(new MediaStream(stream.getTracks()));
    };
    try {
      let ns;
      try { ns = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { exact: next } }, audio: false }); }
      catch (e1) { ns = await navigator.mediaDevices.getUserMedia({ video: { facingMode: next }, audio: false }); }
      await swap(ns);
      setFacing(next);
    } catch (e) {
      try { await swap(await navigator.mediaDevices.getUserMedia({ video: { facingMode: facing }, audio: false })); } catch (e2) {}
      showMessage("অন্য ক্যামেরা চালু করা যায়নি", "error");
    }
  };

  const toggleSpeaker = async () => {
    const els = Array.from(document.querySelectorAll("video,audio")).filter((el) => el.srcObject && !el.muted);
    if (!els.length || typeof els[0].setSinkId !== "function") {
      showMessage("এই অ্যাপ/ব্রাউজারে Speaker বদলানো যায় না। ফোনের Volume বাড়াও।");
      return;
    }
    try {
      const devs = await navigator.mediaDevices.enumerateDevices();
      const outs = devs.filter((d) => d.kind === "audiooutput");
      const want = !speakerOn;
      const pick = want
        ? outs.find((d) => /speaker/i.test(d.label))
        : outs.find((d) => /earpiece|receiver|phone/i.test(d.label)) || outs.find((d) => d.deviceId === "default");
      if (!pick) { showMessage("Speaker বদলানোর অপশন পাওয়া যায়নি।"); return; }
      await Promise.all(els.map((el) => el.setSinkId(pick.deviceId)));
      setSpeakerOn(want);
    } catch (e) {
      showMessage("Speaker বদলানো যায়নি: " + e.message, "error");
    }
  };

  // listen for incoming calls on my own channel
  useEffect(() => {
    if (!me || Platform.OS !== "web") return;
    const ch = supabase
      .channel("invite-" + me)
      .on("broadcast", { event: "invite" }, ({ payload }) => {
        if (callRef.current || incomingRef.current) return;
        incomingRef.current = payload;
        setIncoming(payload);
      })
      .on("broadcast", { event: "cancel" }, ({ payload }) => {
        if (incomingRef.current && incomingRef.current.callId === payload.callId) {
          incomingRef.current = null;
          setIncoming(null);
        }
      })
      .on("broadcast", { event: "reject" }, () => {
        if (callRef.current && callRef.current.status === "calling") {
          showMessage("কল রিজেক্ট করা হয়েছে");
          finishCall(false);
        }
      })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [me]);

  // call timer
  useEffect(() => {
    if (call?.status !== "connected") return;
    setCallSecs(0);
    const t = setInterval(() => setCallSecs((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [call?.status]);

  const callOverlay =
    Platform.OS === "web" && (call || incoming) ? (
      <CallView
        call={call}
        incoming={incoming}
        localStream={localStream}
        remoteStream={remoteStream}
        secs={callSecs}
        muted={muted}
        camOff={camOff}
        facing={facing}
        speakerOn={speakerOn}
        onAccept={acceptCall}
        onDecline={declineCall}
        onEnd={() => finishCall(true)}
        onMute={toggleMute}
        onCam={toggleCam}
        onFlip={flipCamera}
        onSpeaker={toggleSpeaker}
      />
    ) : null;

  // ---------- GROUP CHAT ----------
  const fetchGroups = async () => {
    const [g, m, msgs] = await Promise.all([
      supabase.from("groups").select("id,name,created_by,created_at"),
      supabase.from("group_members").select("group_id,user_id,role"),
      supabase.from("group_messages").select("*").order("created_at", { ascending: true }).limit(1000),
    ]);
    if (!g.error) setGroups(g.data || []);
    if (!m.error) setGroupMembers(m.data || []);
    if (!msgs.error) setGroupMsgs(msgs.data || []);
  };

  useEffect(() => {
    if (!me) { setGroups([]); setGroupMembers([]); setGroupMsgs([]); setGroupChat(null); return; }
    fetchGroups();
    const ch = supabase
      .channel("groups-" + me)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "group_messages" }, (payload) => {
        const m = payload.new;
        setGroupMsgs((prev) => (prev.some((x) => x.id === m.id) ? prev : [...prev, m]));
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "group_members" }, () => { fetchGroups(); })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [me]);

  const createGroup = async () => {
    const name = ngName.trim();
    const ids = Object.keys(ngSel).filter((k) => ngSel[k]);
    if (!name) { showMessage("গ্রুপের নাম লেখো", "error"); return; }
    if (ids.length < 1) { showMessage("কমপক্ষে একজন সদস্য বেছে নাও", "error"); return; }
    setLoading(true);
    try {
      const { data, error } = await supabase.rpc("create_group", { p_name: name, p_members: ids });
      if (error) throw error;
      await fetchGroups();
      setShowNewGroup(false);
      setNgName("");
      setNgSel({});
      setGroupChat(data);
    } catch (error) {
      showMessage("গ্রুপ বানানো যায়নি: " + error.message, "error");
    } finally {
      setLoading(false);
    }
  };

  const sendGroupMsg = async (payload) => {
    if (!groupChat) return;
    const { data, error } = await supabase
      .from("group_messages")
      .insert({ group_id: groupChat, sender_id: me, content: "", ...payload })
      .select()
      .single();
    if (error) throw error;
    setGroupMsgs((prev) => (prev.some((x) => x.id === data.id) ? prev : [...prev, data]));
  };

  const sendGroupText = async () => {
    const text = groupInput.trim();
    if (!text) return;
    setGroupInput("");
    try { await sendGroupMsg({ content: text }); }
    catch (error) { setGroupInput(text); showMessage("পাঠানো যায়নি: " + error.message, "error"); }
  };

  const sendGroupLike = async () => {
    try { await sendGroupMsg({ content: "👍", media_type: "sticker" }); }
    catch (error) { showMessage("পাঠানো যায়নি: " + error.message, "error"); }
  };

  const sendGroupMedia = async () => {
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) { showMessage("Gallery permission দিতে হবে", "error"); return; }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images", "videos"], allowsEditing: false, quality: 0.8, videoMaxDuration: 60,
      });
      if (result.canceled || !result.assets?.length) return;
      const a = result.assets[0];
      if (a.fileSize && a.fileSize > MAX_VIDEO_MB * 1024 * 1024) {
        showMessage("ফাইল " + MAX_VIDEO_MB + "MB এর বেশি হতে পারবে না", "error");
        return;
      }
      setGroupSending(true);
      const type = a.type === "video" ? "video" : "image";
      const url = await uploadChatMedia(a, type, groupChat);
      await sendGroupMsg({ media_url: url, media_type: type });
    } catch (error) {
      showMessage("পাঠানো যায়নি: " + error.message, "error");
    } finally {
      setGroupSending(false);
    }
  };

  const leaveGroup = async () => {
    const gid = groupChat;
    try {
      const { error } = await supabase.from("group_members").delete().eq("group_id", gid).eq("user_id", me);
      if (error) throw error;
      setShowGroupInfo(false);
      setGroupChat(null);
      fetchGroups();
    } catch (error) {
      showMessage("গ্রুপ ছাড়া যায়নি: " + error.message, "error");
    }
  };

  // ---------- MESSAGE ACTIONS (react / edit within 5 min / unsend) ----------
  const canEdit = (m) =>
    !!m && m.sender_id === me && !m.deleted && !m.media_type && !!m.content &&
    Date.now() - new Date(m.created_at).getTime() < EDIT_WINDOW_MS;

  const reactToMessage = async (m, emoji) => {
    setMsgMenu(null);
    const mineR = reactions.find((r) => r.message_id === m.id && r.user_id === me);
    const removing = !!mineR && mineR.emoji === emoji;

    setReactions((prev) => {
      const rest = prev.filter((r) => !(r.message_id === m.id && r.user_id === me));
      return removing ? rest : [...rest, { message_id: m.id, user_id: me, emoji }];
    });

    try {
      if (removing) {
        const { error } = await supabase.from("message_reactions").delete()
          .eq("message_id", m.id).eq("user_id", me);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("message_reactions")
          .upsert({ message_id: m.id, user_id: me, emoji }, { onConflict: "message_id,user_id" });
        if (error) throw error;
      }
    } catch (error) {
      showMessage("React দেওয়া যায়নি: " + error.message, "error");
      fetchReactions();
    }
  };

  const unsendMessage = async (m) => {
    setMsgMenu(null);
    try {
      const { error } = await supabase
        .from("messages")
        .update({ deleted: true, content: "", media_url: null, media_type: null })
        .eq("id", m.id)
        .eq("sender_id", me);
      if (error) throw error;
      setAllMessages((prev) =>
        prev.map((x) => (x.id === m.id ? { ...x, deleted: true, content: "", media_url: null, media_type: null } : x))
      );
    } catch (error) {
      showMessage("Unsend করা যায়নি: " + error.message, "error");
    }
  };

  const startEdit = (m) => {
    setMsgMenu(null);
    setEditingMsg(m);
    setChatInput(m.content);
  };

  const cancelEdit = () => { setEditingMsg(null); setChatInput(""); };

  const saveEdit = async () => {
    const m = editingMsg;
    const content = chatInput.trim();
    if (!m) return;
    if (!content) { showMessage("লেখা খালি রাখা যাবে না", "error"); return; }
    if (!canEdit(m)) {
      showMessage("৫ মিনিট পার হয়ে গেছে, আর Edit করা যায় না", "error");
      cancelEdit();
      return;
    }
    if (content === m.content) { cancelEdit(); return; }

    try {
      const editedAt = new Date().toISOString();
      const { error } = await supabase
        .from("messages")
        .update({ content, edited_at: editedAt })
        .eq("id", m.id)
        .eq("sender_id", me);
      if (error) throw error;
      setAllMessages((prev) => prev.map((x) => (x.id === m.id ? { ...x, content, edited_at: editedAt } : x)));
      cancelEdit();
    } catch (error) {
      showMessage("Edit করা যায়নি: " + error.message, "error");
    }
  };

  const previewOf = (m) =>
    !m ? "" :
    m.deleted ? "Message unsent" :
    m.media_type === "image" ? "📷 Photo" :
    m.media_type === "video" ? "🎥 Video" :
    m.media_type === "audio" ? "🎤 Voice message" :
    m.media_type === "location" ? "📍 Location" :
    m.media_type === "file" ? "📎 " + m.content :
    m.content;

  const fetchPrefs = async () => {
    const { data, error } = await supabase.from("chat_prefs").select("*");
    if (error) { console.log("Prefs load error:", error.message); return; }
    const map = {};
    (data || []).forEach((r) => { map[r.peer_id] = r; });
    setPrefs(map);
  };

  const savePref = async (peerId, patch) => {
    const next = { ...(prefs[peerId] || {}), ...patch };
    setPrefs((prev) => ({ ...prev, [peerId]: { peer_id: peerId, ...next } }));
    const { error } = await supabase
      .from("chat_prefs")
      .upsert(
        {
          user_id: me, peer_id: peerId, muted: !!next.muted, cleared_at: next.cleared_at || null,
          ...(next.pinned !== undefined ? { pinned: !!next.pinned } : {}),
          ...(next.archived !== undefined ? { archived: !!next.archived } : {}),
        },
        { onConflict: "user_id,peer_id" }
      );
    if (error) showMessage("Save হয়নি: " + error.message, "error");
  };

  const sendSticker = async (emoji) => {
    setShowEmoji(false);
    try { await insertMessage({ content: emoji, media_type: "sticker" }); }
    catch (e) { showMessage("Sticker পাঠানো যায়নি: " + e.message, "error"); }
  };

  const sendLocation = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      showMessage("Location পাওয়া যায়নি", "error");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          await insertMessage({
            content: pos.coords.latitude.toFixed(6) + "," + pos.coords.longitude.toFixed(6),
            media_type: "location",
          });
          setShowEmoji(false);
        } catch (e) { showMessage("Location পাঠানো যায়নি: " + e.message, "error"); }
      },
      (err) => showMessage("Location এর অনুমতি দাও: " + err.message, "error"),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const sendFile = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
      if (res.canceled || !res.assets?.length) return;
      const a = res.assets[0];
      if (a.size && a.size > 25 * 1024 * 1024) { showMessage("ফাইল ২৫MB এর বেশি হতে পারবে না", "error"); return; }
      setSendingMedia(true);
      const url = await uploadChatMedia({ uri: a.uri, mimeType: a.mimeType || "application/octet-stream", fileName: a.name }, "file", chatUser.id);
      await insertMessage({ content: a.name || "file", media_url: url, media_type: "file" });
      setShowEmoji(false);
    } catch (e) {
      showMessage("ফাইল পাঠানো যায়নি: " + e.message, "error");
    } finally {
      setSendingMedia(false);
    }
  };

  const forwardTo = async (peer) => {
    const m = forwardMsg;
    if (!m) return;
    setForwardMsg(null);
    try {
      let mediaUrl = m.media_url || null;
      if (mediaUrl && mediaUrl.startsWith("chat:")) {
        const oldPath = mediaUrl.slice(5);
        const ext = oldPath.split(".").pop();
        const newPath = `${me}/${peer.id}/${Date.now()}.${ext}`;
        const { error: copyError } = await supabase.storage.from(CHAT_BUCKET).copy(oldPath, newPath);
        if (copyError) throw copyError;
        mediaUrl = "chat:" + newPath;
      }
      const { data, error } = await supabase
        .from("messages")
        .insert({
          sender_id: me, receiver_id: peer.id, read: false, forwarded: true,
          content: m.content || "", media_url: mediaUrl, media_type: m.media_type || null,
        })
        .select()
        .single();
      if (error) throw error;
      addMessage(data);
      showMessage("Forward করা হয়েছে → " + peer.name, "success");
    } catch (e) {
      showMessage("Forward হয়নি: " + e.message, "error");
    }
  };

  const insertMessage = async (payload) => {
    const { data, error } = await supabase
      .from("messages")
      .insert({
        sender_id: me, receiver_id: chatUser.id, read: false, content: "",
        ...(replyMsg ? { reply_to: replyMsg.id } : {}),
        ...payload,
      })
      .select()
      .single();
    if (error) throw error;
    addMessage(data);
    setReplyMsg(null);
  };

  const sendMessage = async () => {
    if (editingMsg) { await saveEdit(); return; }
    const content = chatInput.trim();
    if (!content || !chatUser || !me) return;
    setChatInput("");
    try {
      await insertMessage({ content });
    } catch (error) {
      setChatInput(content);
      showMessage("Message পাঠানো যায়নি: " + error.message, "error");
    }
  };

  // PHOTO / VIDEO IN CHAT
  const sendChatMedia = async () => {
    if (!chatUser || !me) return;
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) { showMessage("Gallery permission দিতে হবে", "error"); return; }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images", "videos"], allowsEditing: false, quality: 0.8, videoMaxDuration: 60,
      });
      if (result.canceled || !result.assets?.length) return;

      const a = result.assets[0];
      if (a.fileSize && a.fileSize > MAX_VIDEO_MB * 1024 * 1024) {
        showMessage("ফাইল " + MAX_VIDEO_MB + "MB এর বেশি হতে পারবে না", "error");
        return;
      }

      setSendingMedia(true);
      const type = a.type === "video" ? "video" : "image";
      const url = await uploadChatMedia(a, type, chatUser.id);
      await insertMessage({ media_url: url, media_type: type });
    } catch (error) {
      showMessage("পাঠানো যায়নি: " + error.message, "error");
    } finally {
      setSendingMedia(false);
    }
  };

  // VOICE MESSAGE
  const startRecording = async () => {
    try {
      const permission = await AudioModule.requestRecordingPermissionsAsync();
      if (!permission.granted) { showMessage("Microphone permission দিতে হবে", "error"); return; }
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      setRecording(true);
    } catch (error) {
      showMessage("Record শুরু করা যায়নি: " + error.message, "error");
    }
  };

  const stopRecording = async (send) => {
    try {
      setRecording(false);
      await recorder.stop();
      await setAudioModeAsync({ allowsRecording: false });
      const uri = recorder.uri;
      if (!send || !uri) return;

      setSendingMedia(true);
      const asset = { uri, mimeType: Platform.OS === "web" ? "audio/webm" : "audio/mp4" };
      const url = await uploadChatMedia(asset, "audio", chatUser.id);
      await insertMessage({ media_url: url, media_type: "audio" });
    } catch (error) {
      showMessage("Voice পাঠানো যায়নি: " + error.message, "error");
    } finally {
      setSendingMedia(false);
    }
  };

  // ---------- SETTINGS ----------
  const saveName = async () => {
    const clean = newName.trim();
    if (!clean) { showMessage("নতুন নাম লিখো", "error"); return; }

    setSettingsLoading(true);
    try {
      const { error } = await supabase.auth.updateUser({ data: { full_name: clean } });
      if (error) throw error;
      await supabase.from("profiles").update({ name: clean }).eq("id", me);
      setNewName("");
      fetchProfiles();
      showMessage("নাম বদলানো হয়েছে!", "success");
    } catch (error) {
      showMessage("নাম বদলানো যায়নি: " + error.message, "error");
    } finally {
      setSettingsLoading(false);
    }
  };

  const changePassword = async () => {
    if (newPassword.length < 6) { showMessage("Password কমপক্ষে 6 অক্ষরের হতে হবে", "error"); return; }
    if (newPassword !== confirmPassword) { showMessage("দুটি Password মিলছে না", "error"); return; }

    setSettingsLoading(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setNewPassword("");
      setConfirmPassword("");
      showMessage("Password বদলানো হয়েছে!", "success");
    } catch (error) {
      showMessage("Password বদলানো যায়নি: " + error.message, "error");
    } finally {
      setSettingsLoading(false);
    }
  };

  // ---------- HELPERS ----------
  const formatDate = (date) => {
    if (!date) return "Just now";
    const difference = Date.now() - new Date(date).getTime();
    if (difference < 60000) return "Just now";
    if (difference < 3600000) return Math.floor(difference / 60000) + "m";
    if (difference < 86400000) return Math.floor(difference / 3600000) + "h";
    if (difference < 604800000) return Math.floor(difference / 86400000) + "d";
    return new Date(date).toLocaleDateString();
  };

  const formatClock = (date) =>
    new Date(date).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

  const siteOrigin = () =>
    Platform.OS === "web" && typeof window !== "undefined" ? window.location.origin : "https://shakilhub.vercel.app";
  const copyText = async (text, okMsg) => {
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(text);
        showMessage(okMsg, "success");
        return;
      }
      throw new Error("no clipboard");
    } catch (e) {
      showMessage(text);
    }
  };
  const copyPostLink = (post) => { setMenuPostId(null); copyText(siteOrigin() + "/?post=" + post.id, "লিংক কপি হয়েছে!"); };
  const copyProfileLink = (uid) => copyText(siteOrigin() + "/?u=" + uid, "প্রোফাইল লিংক কপি হয়েছে!");

  const listTime = (date) => {
    const d = new Date(date);
    const now = new Date();
    if (d.toDateString() === now.toDateString()) {
      return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }).toLowerCase();
    }
    if (now - d < 6 * 86400000) return d.toLocaleDateString([], { weekday: "short" });
    return d.toLocaleDateString([], { day: "numeric", month: "short" });
  };

  const listPreview = (m) => {
    if (!m) return "";
    const mine = m.sender_id === me;
    if (m.deleted) return mine ? "You unsent a message" : "Message unsent";
    if (m.media_type === "image") return mine ? "You sent a photo." : "Sent a photo.";
    if (m.media_type === "video") return mine ? "You sent a video." : "Sent a video.";
    if (m.media_type === "audio") return mine ? "You sent a voice message." : "Sent a voice message.";
    if (m.media_type === "location") return mine ? "You shared a location." : "Shared a location.";
    if (m.media_type === "file") return mine ? "You sent a file." : "Sent a file.";
    return (mine ? "You: " : "") + (m.content || "");
  };

  // MESSENGER NOTES (a short status above the avatar for 24 hours)
  const noteOf = (id) => {
    const pr = profileMap[id];
    if (!pr || !pr.note || !pr.note_at) return "";
    return Date.now() - new Date(pr.note_at).getTime() < 24 * 3600 * 1000 ? pr.note : "";
  };

  const saveNote = async (text) => {
    const t = (text || "").trim().slice(0, 60);
    const payload = t ? { note: t, note_at: new Date().toISOString() } : { note: null, note_at: null };
    const { error } = await supabase.from("profiles").update(payload).eq("id", me);
    if (error) { showMessage("Note save হয়নি: " + error.message, "error"); return; }
    setNoteEdit(false);
    setNoteText("");
    fetchProfiles();
  };

  const togglePin = (peerId) => savePref(peerId, { pinned: !prefs[peerId]?.pinned });
  const toggleArchive = (peerId) => savePref(peerId, { archived: !prefs[peerId]?.archived });

  const leaveGroupById = async (gid) => {
    try {
      const { error } = await supabase.from("group_members").delete().eq("group_id", gid).eq("user_id", me);
      if (error) throw error;
      fetchGroups();
    } catch (error) {
      showMessage("গ্রুপ ছাড়া যায়নি: " + error.message, "error");
    }
  };

  const noticeBar = notice ? (
    <TouchableOpacity
      onPress={() => setNotice("")}
      style={[styles.feedNotice, noticeType === "error" && styles.errorNotice]}
    >
      <Text style={styles.feedNoticeText}>{notice}</Text>
    </TouchableOpacity>
  ) : null;

  // ---------- POST CARD ----------
  const renderPoll = (post) => {
    const opts = (post.poll && post.poll.options) || [];
    const pid = String(post.id);
    const rows = pollVotes.filter((v) => v.post_id === pid);
    const mineVote = rows.find((v) => v.user_id === me);
    const total = rows.length;
    const showResults = !!mineVote || post.user_id === me;
    return (
      <View style={styles.pollBox}>
        {opts.map((o, i) => {
          const n = rows.filter((v) => v.option_idx === i).length;
          const pct = total ? Math.round((n / total) * 100) : 0;
          const picked = !!mineVote && mineVote.option_idx === i;
          return (
            <TouchableOpacity key={i} style={[styles.pollOpt, picked && styles.pollOptOn]} onPress={() => votePoll(post, i)}>
              {showResults ? <View style={[styles.pollFill, { width: pct + "%" }]} /> : null}
              <Text style={[styles.pollText, picked && { color: BLUE }]} numberOfLines={2}>{o}</Text>
              {picked ? <Ionicons name="checkmark-circle" size={18} color={BLUE} /> : null}
              {showResults ? <Text style={styles.pollPct}>{pct}%</Text> : null}
            </TouchableOpacity>
          );
        })}
        <Text style={styles.pollTotal}>{total} vote{total === 1 ? "" : "s"}{mineVote ? " · তুমি ভোট দিয়েছো" : ""}</Text>
      </View>
    );
  };

  const renderPost = (post) => {
    needStats(post.id);
    if (post.user_id !== me) pendingViews.current.add(String(post.id));
    if (hiddenPosts[post.id]) return null;
    const myReaction = REACTIONS.find((r) => r.key === likes[post.id]);
    const mine = post.user_id === me;
    const topReactions = Object.entries(reactionStats[post.id] || {})
      .filter(([, count]) => count > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([key]) => REACTIONS.find((r) => r.key === key))
      .filter(Boolean);
    const likeTotal = likeCounts[post.id] || 0;
    const commentTotal = commentCounts[post.id] || 0;
    const posterName = profileMap[post.user_id]?.name || post.user_name || "ShakilHub User";
    const priv = PRIVACY[post.privacy || "public"] || PRIVACY.public;
    const isEditing = !!editingPost && editingPost.id === post.id;
    const original = post.shared_post_id ? postById(post.shared_post_id) : null;
    const origOk = !!original && canSee(original);
    const isSaved = saved.includes(String(post.id));
    const imgs = postImgsOf(post);
    const shareCount = posts.filter((x) => x.shared_post_id && String(x.shared_post_id) === String(post.id)).length;
    const longText = !!post.content && post.content.length > 280 && !expandedText[post.id];
    const shownText = longText ? post.content.slice(0, 280).trim() + "…" : post.content;

    const allComments = (comments[post.id] || []).filter((c) => !blocks.includes(c.user_id));
    const topComments = allComments.filter((c) => !c.parent_id);
    const repliesOf = (cid) => allComments.filter((c) => String(c.parent_id) === String(cid));

    const renderComment = (comment, isReply) => {
      const cid = String(comment.id);
      const likeN = commentLikes.filter((x) => x.comment_id === cid).length;
      const liked = commentLikes.some((x) => x.comment_id === cid && x.user_id === me);
      const cName = profileMap[comment.user_id]?.name || comment.user_name;
      return (
        <View key={comment.id} style={[styles.commentRow, isReply && { marginLeft: 40 }]}>
          <TouchableOpacity onPress={() => openProfile(comment.user_id)}>
            <Avatar name={cName} size={isReply ? 26 : 32} uri={avatarOf(comment.user_id)} />
          </TouchableOpacity>
          <View style={styles.commentBubbleWrap}>
            <View style={styles.commentItem}>
              <Text style={styles.commentUser}>{cName}</Text>
              <Text style={styles.commentContent}>{comment.content}</Text>
              {likeN > 0 ? (
                <View style={styles.commentLikeBadge}>
                  <Text style={styles.commentLikeBadgeText}>👍 {likeN}</Text>
                </View>
              ) : null}
            </View>
            <View style={styles.commentActions}>
              <Text style={styles.commentDate}>{formatDate(comment.created_at)}</Text>
              <TouchableOpacity onPress={() => toggleCommentLike(comment)}>
                <Text style={[styles.commentAct, liked && { color: BLUE }]}>Like</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setReplyTo({ postId: post.id, commentId: comment.parent_id || comment.id, name: cName })}
              >
                <Text style={styles.commentAct}>Reply</Text>
              </TouchableOpacity>
              {comment.user_id === me ? (
                <TouchableOpacity onPress={() => deleteComment(comment)}>
                  <Text style={[styles.commentAct, { color: "#E41E3F" }]}>Delete</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </View>
        </View>
      );
    };

    return (
      <View key={post.id} style={styles.postCard}>
        <View style={styles.postHeader}>
          <TouchableOpacity onPress={() => openProfile(post.user_id)}>
            <Avatar name={posterName} uri={avatarOf(post.user_id)} />
          </TouchableOpacity>

          <View style={styles.postUserInfo}>
            <TouchableOpacity onPress={() => openProfile(post.user_id)}>
              <Text style={styles.postUserName}>
                {posterName}
                {profileMap[post.user_id]?.verified ? <Text style={styles.verifiedMark}> ✔</Text> : null}
                {post.shared_post_id ? <Text style={styles.postSharedTag}> shared a post</Text> : null}
                {post.feeling ? <Text style={styles.postSharedTag}> is feeling {post.feeling}</Text> : null}
                {Array.isArray(post.tagged) && post.tagged.length ? <Text style={styles.postSharedTag}> with {post.tagged.map((t) => t.name).join(", ")}</Text> : null}
                {post.location ? <Text style={styles.postSharedTag}> at 📍 {post.location}</Text> : null}
              </Text>
            </TouchableOpacity>
            <View style={styles.postMetaRow}>
              <Text style={styles.postTime}>
                {formatDate(post.created_at)}
                {post.edited_at ? " · Edited" : ""} ·{" "}
              </Text>
              <Ionicons name={priv.icon} size={12} color="#65676B" />
            </View>
          </View>

          {!mine && !iFollow(post.user_id) ? (
            <TouchableOpacity onPress={() => toggleFollow(post.user_id)}>
              <Text style={styles.followInline}>Follow</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity
            style={styles.moreButton}
            onPress={() => setMenuPostId(menuPostId === post.id ? null : post.id)}
          >
            <Ionicons name="ellipsis-horizontal" size={22} color="#65676B" />
          </TouchableOpacity>
          {!mine ? (
            <TouchableOpacity style={styles.moreButton} onPress={() => hidePost(post.id)}>
              <Ionicons name="close" size={24} color="#65676B" />
            </TouchableOpacity>
          ) : null}
        </View>

        {menuPostId === post.id ? (
          <View style={styles.postMenu}>
            <TouchableOpacity style={styles.pmRow} onPress={() => toggleSave(post)}>
              <Ionicons name={isSaved ? "bookmark" : "bookmark-outline"} size={20} color="#050505" />
              <Text style={styles.pmText}>{isSaved ? "Unsave post" : "Save post"}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.pmRow} onPress={() => copyPostLink(post)}>
              <Ionicons name="link-outline" size={20} color="#050505" />
              <Text style={styles.pmText}>Copy link</Text>
            </TouchableOpacity>

            {mine ? (
              <>
                <TouchableOpacity style={styles.pmRow} onPress={() => startEditPost(post)}>
                  <Ionicons name="create-outline" size={20} color="#050505" />
                  <Text style={styles.pmText}>Edit post</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.pmRow} onPress={() => changePostPrivacy(post)}>
                  <Ionicons name={priv.icon} size={20} color="#050505" />
                  <Text style={styles.pmText}>Who can see: {priv.label} (change)</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.pmRow} onPress={() => deletePost(post.id)}>
                  <Ionicons name="trash-outline" size={20} color="#E41E3F" />
                  <Text style={[styles.pmText, { color: "#E41E3F" }]}>Delete post</Text>
                </TouchableOpacity>
              </>
            ) : (
              <>
                <TouchableOpacity
                  style={styles.pmRow}
                  onPress={() => { setMenuPostId(null); setReportTarget({ type: "post", id: post.id }); }}
                >
                  <Ionicons name="flag-outline" size={20} color="#050505" />
                  <Text style={styles.pmText}>Report post</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.pmRow} onPress={() => blockUser(post.user_id)}>
                  <Ionicons name="ban-outline" size={20} color="#E41E3F" />
                  <Text style={[styles.pmText, { color: "#E41E3F" }]}>Block {posterName}</Text>
                </TouchableOpacity>
              </>
            )}
          </View>
        ) : null}

        {isEditing ? (
          <View style={styles.postEditBox}>
            <TextInput
              style={styles.postEditInput}
              value={editingPost.text}
              onChangeText={(v) => setEditingPost((e) => ({ ...e, text: v }))}
              multiline
              autoFocus
            />
            <View style={styles.postEditBtns}>
              <TouchableOpacity style={styles.secondaryBtn} onPress={() => setEditingPost(null)}>
                <Text style={styles.secondaryBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.primaryBtn} onPress={saveEditPost}>
                <Text style={styles.primaryBtnText}>Save</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : post.content ? (
          post.bg_color && imgs.length === 0 && !post.video_url ? (
            <View style={[styles.bgPost, { backgroundColor: post.bg_color }]}>
              <Text style={styles.bgPostText}>{post.content}</Text>
            </View>
          ) : (
            <>
              {renderRich(shownText, post.mentions, styles.postContent)}
              {longText ? (
                <TouchableOpacity onPress={() => setExpandedText((prev) => ({ ...prev, [post.id]: true }))}>
                  <Text style={styles.seeMore}>See more</Text>
                </TouchableOpacity>
              ) : null}
            </>
          )
        ) : null}

        {imgs.length ? <PostImages list={imgs} layout={post.photo_layout} onOpen={(i) => setPhotoViewer({ list: imgs, index: i })} /> : null}
        {post.video_url ? <PostVideo uri={post.video_url} style={styles.postVideo} autoSize /> : null}

        {post.poll && post.poll.options ? renderPoll(post) : null}

        {post.shared_post_id ? (
          <View style={styles.embed}>
            {origOk ? (
              <>
                <View style={styles.embedHead}>
                  <TouchableOpacity onPress={() => openProfile(original.user_id)}>
                    <Avatar
                      name={profileMap[original.user_id]?.name || original.user_name}
                      size={32}
                      uri={avatarOf(original.user_id)}
                    />
                  </TouchableOpacity>
                  <View style={{ marginLeft: 8 }}>
                    <Text style={styles.postUserName}>{profileMap[original.user_id]?.name || original.user_name}</Text>
                    <Text style={styles.postTime}>{formatDate(original.created_at)}</Text>
                  </View>
                </View>
                {original.content ? renderRich(original.content, original.mentions, styles.embedText) : null}
                {postImgsOf(original).length ? (
                  <PostImages list={postImgsOf(original)} onOpen={(i) => setPhotoViewer({ list: postImgsOf(original), index: i })} />
                ) : null}
                {original.video_url ? <PostVideo uri={original.video_url} style={styles.postVideo} autoSize /> : null}
              </>
            ) : (
              <Text style={styles.embedMissing}>এই Post টি আর পাওয়া যাচ্ছে না, অথবা তুমি এটা দেখতে পারবে না।</Text>
            )}
          </View>
        ) : null}

        <View style={styles.fbActionBar}>
          <View style={styles.fbActionLeft}>
            <View style={styles.likeWrap}>
              {pickerPostId === post.id ? (
                <Pressable style={styles.reactionPicker} onHoverOut={() => setPickerPostId(null)}>
                  {REACTIONS.map((r) => (
                    <TouchableOpacity key={r.key} style={styles.reactionOption} onPress={() => reactToPost(post.id, r.key)}>
                      <Text style={styles.reactionEmoji}>{r.emoji}</Text>
                    </TouchableOpacity>
                  ))}
                </Pressable>
              ) : null}

              <Pressable
                style={styles.fbAction}
                onPress={() => toggleLike(post.id)}
                onLongPress={() => setPickerPostId(post.id)}
                delayLongPress={350}
                onHoverIn={() => setPickerPostId(post.id)}
              >
                {myReaction ? (
                  <Text style={styles.myReactionEmoji}>{myReaction.emoji}</Text>
                ) : (
                  <Ionicons name="thumbs-up-outline" size={22} color="#65676B" />
                )}
                <Text style={[styles.fbCount, myReaction && { color: myReaction.color }]}>
                  {myReaction ? myReaction.label : "Like"}
                </Text>
              </Pressable>
            </View>

            <TouchableOpacity style={styles.fbAction} onPress={() => toggleComments(post.id)}>
              <Ionicons name="chatbubble-outline" size={21} color="#65676B" />
              <Text style={styles.fbCount}>{commentTotal > 0 ? commentTotal : "Comment"}</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.fbAction} onPress={() => { setShareCaption(""); setShareTarget(post); }}>
              <Ionicons name="arrow-redo-outline" size={22} color="#65676B" />
              <Text style={styles.fbCount}>{shareCount > 0 ? shareCount : "Share"}</Text>
            </TouchableOpacity>
          </View>

          {likeTotal > 0 ? (
            <TouchableOpacity style={styles.reactionSummary} onPress={() => setReactList(post.id)}>
              <View style={styles.reactionIcons}>
                {(topReactions.length ? topReactions : [REACTIONS[0]]).map((r, index) => (
                  <View
                    key={r.key}
                    style={[styles.reactionIconCircle, { marginLeft: index === 0 ? 0 : -6, zIndex: 3 - index }]}
                  >
                    <Text style={styles.reactionIconText}>{r.emoji}</Text>
                  </View>
                ))}
              </View>
              <Text style={styles.fbCount}>{likeTotal}</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {expandedComments[post.id] ? (
          <View style={styles.commentsBox}>
            {topComments.map((c) => (
              <View key={c.id}>
                {renderComment(c, false)}
                {repliesOf(c.id).map((r) => renderComment(r, true))}
              </View>
            ))}

            {topComments.length === 0 ? (
              <Text style={styles.noComments}>এখনো কোনো Comment নেই। প্রথম Comment টি তুমি করো!</Text>
            ) : null}

            {replyTo && replyTo.postId === post.id ? (
              <View style={styles.replyBar}>
                <Text style={styles.replyBarText}>Replying to {replyTo.name}</Text>
                <TouchableOpacity onPress={() => setReplyTo(null)}>
                  <Ionicons name="close" size={18} color="#65676B" />
                </TouchableOpacity>
              </View>
            ) : null}

            <View style={styles.commentInputRow}>
              <Avatar name={userName} size={32} uri={avatarOf(me)} />
              <TextInput
                style={styles.commentInput}
                placeholder={replyTo && replyTo.postId === post.id ? "Write a reply..." : "Write a comment..."}
                placeholderTextColor="#65676B"
                value={commentInputs[post.id] || ""}
                onChangeText={(value) => setCommentInputs((previous) => ({ ...previous, [post.id]: value }))}
                onSubmitEditing={() => addComment(post.id)}
              />
              <TouchableOpacity
                style={styles.commentSend}
                onPress={() => addComment(post.id)}
                disabled={!!commentLoading[post.id]}
              >
                {commentLoading[post.id] ? (
                  <ActivityIndicator color={BLUE} size="small" />
                ) : (
                  <Ionicons name="send" size={20} color={BLUE} />
                )}
              </TouchableOpacity>
            </View>
          </View>
        ) : null}
      </View>
    );
  };

  const renderFriendBtn = (uid) => {
    const fs = friendStatus(uid);
    if (fs.state === "none") {
      return (
        <TouchableOpacity style={styles.primaryBtn} onPress={() => sendFriendReq(uid)}>
          <Text style={styles.primaryBtnText}>Add friend</Text>
        </TouchableOpacity>
      );
    }
    if (fs.state === "sent") {
      return (
        <TouchableOpacity style={styles.secondaryBtn} onPress={() => removeFriendRow(fs.row)}>
          <Text style={styles.secondaryBtnText}>Cancel request</Text>
        </TouchableOpacity>
      );
    }
    if (fs.state === "received") {
      return (
        <TouchableOpacity style={styles.primaryBtn} onPress={() => acceptFriend(fs.row)}>
          <Text style={styles.primaryBtnText}>Confirm</Text>
        </TouchableOpacity>
      );
    }
    return (
      <TouchableOpacity
        style={styles.secondaryBtn}
        onPress={() => {
          if (Platform.OS === "web" && typeof window !== "undefined" && !window.confirm("Unfriend?")) return;
          removeFriendRow(fs.row);
        }}
      >
        <Text style={styles.secondaryBtnText}>Friends ✓</Text>
      </TouchableOpacity>
    );
  };

  const renderDashboard = () => {
    const days = dashRange === "today" ? 1 : dashRange === "7" ? 7 : 30;
    const since = Date.now() - days * 86400000;
    const mineP = posts.filter((x) => x.user_id === me && new Date(x.created_at).getTime() >= since);
    mineP.forEach((x) => needStats(x.id));
    const sharesOf = (x) => posts.filter((y) => y.shared_post_id && String(y.shared_post_id) === String(x.id)).length;
    const eng = (x) => (likeCounts[x.id] || 0) + (commentCounts[x.id] || 0) + sharesOf(x);
    const reacts = mineP.reduce((a, x) => a + (likeCounts[x.id] || 0), 0);
    const cmts = mineP.reduce((a, x) => a + (commentCounts[x.id] || 0), 0);
    const shares = mineP.reduce((a, x) => a + sharesOf(x), 0);
    const sorted = [...mineP].sort((a, b) => eng(b) - eng(a));
    const top = sorted[0];
    const cards = [
      ["Posts", mineP.length], ["Views", mineP.reduce((a, x) => a + (postViews[String(x.id)] || 0), 0)], ["Reactions", reacts], ["Comments", cmts],
      ["Shares", shares], ["Engagement", reacts + cmts + shares], ["Followers", followersOf(me).length],
    ];
    return (
      <>
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Creator dashboard</Text>
          <View style={styles.dashChips}>
            {[["30", "30 days"], ["7", "7 days"], ["today", "Today"]].map(([k, label]) => (
              <TouchableOpacity key={k} style={[styles.layoutChip, dashRange === k && styles.layoutChipOn]} onPress={() => setDashRange(k)}>
                <Text style={[styles.layoutChipText, dashRange === k && { color: BLUE }]}>{label}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <View style={styles.dashGrid}>
            {cards.map(([label, value]) => (
              <View key={label} style={styles.dashCard}>
                <Text style={styles.dashLabel}>{label}</Text>
                <Text style={styles.dashValue}>{value}</Text>
              </View>
            ))}
          </View>
          <Text style={styles.settingsHint}>
            Views = কতজন আলাদা মানুষ পোস্ট দেখেছে (Views ট্র্যাকিং চালুর পর থেকে গোনা হয়)। Engagement = Reactions + Comments + Shares। আয় (earnings) এখনো নেই।
          </Text>
        </View>

        {top ? (
          <View style={styles.section}>
            <Text style={styles.settingsHeading}>Top post</Text>
            {renderPost(top)}
          </View>
        ) : (
          <View style={styles.emptyFeed}>
            <Text style={styles.emptyText}>এই সময়ে তুমি কোনো পোস্ট করোনি।</Text>
          </View>
        )}

        {sorted.length > 0 ? (
          <View style={styles.section}>
            <Text style={styles.settingsHeading}>Content</Text>
            {sorted.map((x) => (
              <View key={x.id} style={styles.dashRow}>
                {postImgsOf(x)[0] ? (
                  <Image source={{ uri: postImgsOf(x)[0] }} style={styles.dashThumb} />
                ) : (
                  <View style={[styles.dashThumb, { backgroundColor: x.bg_color || "#E4E6EB", alignItems: "center", justifyContent: "center" }]}>
                    <Ionicons name={x.video_url ? "videocam" : "document-text"} size={20} color={x.bg_color ? "#fff" : "#65676B"} />
                  </View>
                )}
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <Text style={styles.personName} numberOfLines={1}>{x.content || (x.video_url ? "Video" : "Photo")}</Text>
                  <Text style={styles.chatStatus}>
                    {formatDate(x.created_at)} · 👁 {postViews[String(x.id)] || 0} · 👍 {likeCounts[x.id] || 0} · 💬 {commentCounts[x.id] || 0} · ↗ {sharesOf(x)}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        ) : null}
      </>
    );
  };

  const renderMemories = () => {
    const t = new Date();
    const mem = posts.filter((x) => {
      if (x.user_id !== me) return false;
      const d = new Date(x.created_at);
      return d.getMonth() === t.getMonth() && d.getDate() === t.getDate() && d.getFullYear() < t.getFullYear();
    });
    return (
      <>
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Memories</Text>
          <Text style={styles.chatStatus}>আগের বছরগুলোতে আজকের দিনে তোমার পোস্ট</Text>
        </View>
        {mem.length === 0 ? (
          <View style={styles.emptyFeed}>
            <Text style={styles.emptyText}>আজকের দিনে আগের বছরের কোনো পোস্ট নেই।</Text>
          </View>
        ) : (
          mem.map(renderPost)
        )}
      </>
    );
  };

  const renderMenuView = () => {
    const savedPosts = saved.map((id) => postById(id)).filter((x) => x && canSee(x));
    return (
      <>
        <TouchableOpacity style={styles.profileBack} onPress={() => setMenuView(null)}>
          <Ionicons name="arrow-back" size={22} color={BLUE} />
          <Text style={styles.profileBackText}>Back</Text>
        </TouchableOpacity>

        {menuView === "dashboard" ? renderDashboard() : menuView === "memories" ? renderMemories() : menuView === "saved" ? (
          <>
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Saved posts</Text>
            </View>
            {savedPosts.length === 0 ? (
              <View style={styles.emptyFeed}>
                <Text style={styles.emptyText}>এখনো কোনো Post Save করা হয়নি। পোস্টের ⋯ মেনু থেকে "Save post" চাপো।</Text>
              </View>
            ) : (
              savedPosts.map(renderPost)
            )}
          </>
        ) : (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Blocked users</Text>
            {blocks.length === 0 ? (
              <Text style={styles.emptyText}>তুমি কাউকে ব্লক করোনি।</Text>
            ) : (
              blocks.map((id) => {
                const u = profileMap[id] || { name: "ShakilHub User" };
                return (
                  <View key={id} style={styles.personRow}>
                    <Avatar name={u.name} size={48} uri={u.avatar_url} />
                    <View style={styles.personInfo}>
                      <Text style={styles.personName}>{u.name}</Text>
                    </View>
                    <TouchableOpacity style={styles.followBtnOff} onPress={() => unblockUser(id)}>
                      <Text style={styles.secondaryBtnText}>Unblock</Text>
                    </TouchableOpacity>
                  </View>
                );
              })
            )}
          </View>
        )}
      </>
    );
  };

  // ---------- PROFILE SCREEN ----------
  const renderProfile = () => {
    const uid = viewUserId || me;
    const isMe = uid === me;
    const p = profileMap[uid] || {};
    const pName = isMe ? userName : p.name || "ShakilHub User";
    const list = visiblePosts.filter((x) => x.user_id === uid);
    const hasDetails = [...DETAIL_FIELDS, ...CONTACT_FIELDS].some((f) => p[f.key]);
    const followerIds = followersOf(uid);
    const followingIds = followingOf(uid);
    const panelIds = followList === "followers" ? followerIds : followList === "following" ? followingIds : [];

    return (
      <>
        {!isMe ? (
          <TouchableOpacity style={styles.profileBack} onPress={() => setViewUserId(null)}>
            <Ionicons name="arrow-back" size={22} color={BLUE} />
            <Text style={styles.profileBackText}>Back</Text>
          </TouchableOpacity>
        ) : null}

        <View style={styles.profileTop}>
          {p.cover_url ? (
            <Image source={{ uri: p.cover_url }} style={styles.coverImage} resizeMode="cover" />
          ) : (
            <View style={[styles.coverImage, { backgroundColor: "#B8C2D8" }]} />
          )}

          {isMe ? (
            <TouchableOpacity style={styles.coverCam} onPress={() => changePhoto("cover")} disabled={profileBusy}>
              <Ionicons name="camera" size={20} color="#fff" />
            </TouchableOpacity>
          ) : null}

          <View style={styles.avatarWrap} pointerEvents="box-none">
            <View style={styles.avatarRing}>
              <Avatar name={pName} size={112} uri={p.avatar_url} />
            </View>
            {isMe ? (
              <TouchableOpacity style={styles.avatarCam} onPress={() => changePhoto("avatar")} disabled={profileBusy}>
                <Ionicons name="camera" size={18} color="#050505" />
              </TouchableOpacity>
            ) : null}
          </View>

          {profileBusy ? <ActivityIndicator style={styles.profileSpinner} color="#fff" /> : null}
        </View>

        <View style={styles.profileInfo}>
          <Text style={styles.profileName}>{pName}{p.verified ? <Text style={styles.verifiedMark}> ✔</Text> : null}</Text>

          <View style={styles.followRow}>
            <TouchableOpacity onPress={() => setFollowList(followList === "followers" ? null : "followers")}>
              <Text style={styles.followText}>{followerIds.length} followers</Text>
            </TouchableOpacity>
            <Text style={styles.followDot}>•</Text>
            <TouchableOpacity onPress={() => setFollowList(followList === "following" ? null : "following")}>
              <Text style={styles.followText}>{followingIds.length} following</Text>
            </TouchableOpacity>
            <Text style={styles.followDot}>•</Text>
            <Text style={styles.followText}>{friendCount(uid)} friends</Text>
            {!isMe && mutualCount(uid) > 0 ? <Text style={styles.followDot}>•</Text> : null}
            {!isMe && mutualCount(uid) > 0 ? <Text style={styles.followText}>{mutualCount(uid)} mutual</Text> : null}
          </View>

          {isMe ? (
            <TextInput
              style={styles.bioInput}
              placeholder="Bio লিখো..."
              placeholderTextColor="#65676B"
              value={bioText}
              onChangeText={setBioText}
              onBlur={saveBio}
              maxLength={150}
              multiline
            />
          ) : p.bio ? (
            <Text style={styles.bioText}>{p.bio}</Text>
          ) : null}

          <Text style={styles.profileStat}>
            {list.length} {list.length === 1 ? "post" : "posts"}
          </Text>
          {isMe ? <Text style={styles.profileEmail}>{session.user.user_metadata?.phone || session.user.email}</Text> : null}

          <TouchableOpacity onPress={() => copyProfileLink(uid)} style={{ marginTop: 8 }}>
            <Text style={{ color: BLUE, fontWeight: "bold", fontSize: 13 }}>🔗 Copy profile link</Text>
          </TouchableOpacity>

          {!isMe ? (
            <View style={[styles.personButtons, { alignSelf: "stretch", marginTop: 12 }]}>
              {renderFriendBtn(uid)}
              <TouchableOpacity
                style={iFollow(uid) ? styles.secondaryBtn : styles.primaryBtn}
                onPress={() => toggleFollow(uid)}
              >
                <Text style={iFollow(uid) ? styles.secondaryBtnText : styles.primaryBtnText}>
                  {iFollow(uid) ? "Following" : "Follow"}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.secondaryBtn} onPress={() => openChat({ id: uid, name: pName })}>
                <Text style={styles.secondaryBtnText}>Message</Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </View>

        {isMe ? (
          <View style={styles.profileActions}>
            <TouchableOpacity style={styles.primaryBtn} onPress={() => { setMenuView("dashboard"); }}>
              <Text style={styles.primaryBtnText}>Dashboard</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.secondaryBtn} onPress={() => setShowPostModal(true)}>
              <Text style={styles.secondaryBtnText}>+ Create</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {(() => {
          const hls = highlights.filter((h) => h.user_id === uid);
          if (!hls.length && !isMe) return null;
          const cover = (h) => (h.items || [])[0] || {};
          return (
            <View style={styles.settingsCard}>
              <Text style={styles.settingsHeading}>Highlights</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                {isMe ? (
                  <TouchableOpacity
                    style={styles.hlItem}
                    onPress={() => { setHlSel({}); setHlTitle(""); setShowHlNew(true); }}
                  >
                    <View style={[styles.hlCircle, styles.hlNew]}>
                      <Ionicons name="add" size={30} color={BLUE} />
                    </View>
                    <Text style={styles.hlTitle}>New</Text>
                  </TouchableOpacity>
                ) : null}
                {hls.map((h) => {
                  const c = cover(h);
                  return (
                    <TouchableOpacity key={h.id} style={styles.hlItem} onPress={() => setHlViewer({ hl: h, index: 0 })}>
                      <View style={[styles.hlCircle, { backgroundColor: c.bg_color || "#E4E6EB" }]}>
                        {c.image_url ? (
                          <Image source={{ uri: c.image_url }} style={{ width: "100%", height: "100%" }} resizeMode="cover" />
                        ) : c.video_url ? (
                          <Ionicons name="play" size={26} color="#fff" />
                        ) : (
                          <Text style={styles.hlCoverText} numberOfLines={3}>{c.text_content}</Text>
                        )}
                      </View>
                      <Text style={styles.hlTitle} numberOfLines={1}>{h.title}</Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>
          );
        })()}

        {(() => {
          const fIds = friendReqs
            .filter((x) => x.status === "accepted" && (x.sender_id === uid || x.receiver_id === uid))
            .map((x) => (x.sender_id === uid ? x.receiver_id : x.sender_id));
          if (!fIds.length) return null;
          return (
            <View style={styles.settingsCard}>
              <View style={styles.followHead}>
                <Text style={styles.settingsHeading}>Friends</Text>
                <TouchableOpacity onPress={() => setProfileTab("friends")}>
                  <Text style={styles.followInline}>See all</Text>
                </TouchableOpacity>
              </View>
              <Text style={styles.chatStatus}>{fIds.length} friend{fIds.length > 1 ? "s" : ""}</Text>
              <View style={styles.fgGrid}>
                {fIds.slice(0, 6).map((id) => {
                  const u = profileMap[id] || { name: "ShakilHub User" };
                  return (
                    <TouchableOpacity key={id} style={styles.fgItem} onPress={() => openProfile(id)}>
                      <Avatar name={u.name} size={72} uri={u.avatar_url} online={isOnline(id)} />
                      <Text style={styles.fgName} numberOfLines={1}>{u.name}</Text>
                      {id !== me && mutualCount(id) > 0 ? <Text style={styles.sugMutual}>{mutualCount(id)} mutual</Text> : null}
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          );
        })()}

        {isMe || hasDetails ? (
          <View style={styles.settingsCard}>
            <View style={styles.followHead}>
              <Text style={styles.settingsHeading}>Personal details</Text>
              {isMe ? (
                <TouchableOpacity
                  onPress={() => {
                    if (editDetails) setEditDetails(false);
                    else {
                      const d = {};
                      [...DETAIL_FIELDS, ...CONTACT_FIELDS].forEach((f) => { d[f.key] = p[f.key] || ""; });
                      setDraft(d);
                      setEditDetails(true);
                    }
                  }}
                >
                  <Ionicons name={editDetails ? "close" : "create-outline"} size={22} color="#65676B" />
                </TouchableOpacity>
              ) : null}
            </View>

            {isMe && editDetails ? (
              <>
                {[...DETAIL_FIELDS, ...CONTACT_FIELDS].map((f) => (
                  <View key={f.key}>
                    <Text style={styles.detailLabel}>{f.label}</Text>
                    <TextInput
                      style={styles.settingsInput}
                      placeholder={f.ph}
                      placeholderTextColor="#8A8D91"
                      value={draft[f.key] || ""}
                      onChangeText={(v) => setDraft((prev) => ({ ...prev, [f.key]: v }))}
                      autoCapitalize={CONTACT_FIELDS.includes(f) ? "none" : "sentences"}
                    />
                  </View>
                ))}
                <TouchableOpacity style={styles.primaryBtnWide} onPress={saveDetails} disabled={profileBusy}>
                  {profileBusy ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.primaryBtnText}>Save details</Text>}
                </TouchableOpacity>
              </>
            ) : (
              <>
                {DETAIL_FIELDS.filter((f) => p[f.key]).map((f) => (
                  <View key={f.key} style={styles.detailRow}>
                    <Ionicons name={f.icon} size={22} color="#65676B" />
                    <Text style={styles.detailText}>{f.prefix + p[f.key]}</Text>
                  </View>
                ))}

                {CONTACT_FIELDS.some((f) => p[f.key]) ? (
                  <>
                    <Text style={styles.detailSub}>Contact info</Text>
                    {CONTACT_FIELDS.filter((f) => p[f.key]).map((f) => (
                      <TouchableOpacity
                        key={f.key}
                        style={styles.detailRow}
                        onPress={() => Linking.openURL(linkFor(f.key, p[f.key]))}
                      >
                        <Ionicons name={f.icon} size={22} color="#65676B" />
                        <Text style={[styles.detailText, styles.detailLink]}>{p[f.key]}</Text>
                      </TouchableOpacity>
                    ))}
                  </>
                ) : null}

                {!hasDetails ? (
                  <Text style={styles.emptyText}>এখনো কোনো তথ্য দেওয়া হয়নি। ✏️ চেপে তথ্য যোগ করো।</Text>
                ) : null}
              </>
            )}
          </View>
        ) : null}

        {followList ? (
          <View style={styles.section}>
            <View style={styles.followHead}>
              <Text style={styles.sectionTitle}>{followList === "followers" ? "Followers" : "Following"}</Text>
              <TouchableOpacity onPress={() => setFollowList(null)}>
                <Ionicons name="close" size={24} color="#65676B" />
              </TouchableOpacity>
            </View>

            {panelIds.length === 0 ? (
              <Text style={styles.emptyText}>
                {followList === "followers" ? "এখনো কেউ Follow করেনি।" : "এখনো কাউকে Follow করা হয়নি।"}
              </Text>
            ) : (
              panelIds.map((id) => {
                const u = profileMap[id] || { id, name: "ShakilHub User" };
                return (
                  <View key={id} style={styles.personRow}>
                    <TouchableOpacity onPress={() => openProfile(id)}>
                      <Avatar name={u.name} size={48} uri={u.avatar_url} />
                    </TouchableOpacity>
                    <View style={styles.personInfo}>
                      <TouchableOpacity onPress={() => openProfile(id)}>
                        <Text style={styles.personName}>{u.name}</Text>
                      </TouchableOpacity>
                    </View>
                    {id !== me ? (
                      <TouchableOpacity
                        style={iFollow(id) ? styles.followBtnOff : styles.followBtnOn}
                        onPress={() => toggleFollow(id)}
                      >
                        <Text style={iFollow(id) ? styles.secondaryBtnText : styles.primaryBtnText}>
                          {iFollow(id) ? "Following" : "Follow"}
                        </Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                );
              })
            )}
          </View>
        ) : null}

        <View style={styles.ptabs}>
          {[["posts", "Posts"], ["photos", "Photos"], ["videos", "Videos"], ["friends", "Friends"]].map(([k, label]) => (
            <TouchableOpacity key={k} style={[styles.ptab, profileTab === k && styles.ptabOn]} onPress={() => setProfileTab(k)}>
              <Text style={[styles.ptabText, profileTab === k && { color: BLUE }]}>{label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {(() => {
          const photos = list.flatMap((x) => postImgsOf(x));
          const vids = list.filter((x) => x.video_url);
          const friendIds = friendReqs
            .filter((x) => x.status === "accepted" && (x.sender_id === uid || x.receiver_id === uid))
            .map((x) => (x.sender_id === uid ? x.receiver_id : x.sender_id));

          if (profileTab === "photos") {
            return photos.length === 0 ? (
              <View style={styles.emptyFeed}><Text style={styles.emptyText}>এখনো কোনো ছবি নেই।</Text></View>
            ) : (
              <View style={styles.photoGrid}>
                {photos.map((u, i) => (
                  <TouchableOpacity key={u + i} style={styles.photoCell} onPress={() => setPhotoViewer({ list: photos, index: i })}>
                    <Image source={{ uri: u }} style={{ width: "100%", height: "100%" }} resizeMode="cover" />
                  </TouchableOpacity>
                ))}
              </View>
            );
          }
          if (profileTab === "videos") {
            return vids.length === 0 ? (
              <View style={styles.emptyFeed}><Text style={styles.emptyText}>এখনো কোনো ভিডিও নেই।</Text></View>
            ) : (
              vids.map(renderPost)
            );
          }
          if (profileTab === "friends") {
            return (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Friends ({friendIds.length})</Text>
                {friendIds.length === 0 ? (
                  <Text style={styles.emptyText}>এখনো কোনো বন্ধু নেই।</Text>
                ) : (
                  friendIds.map((id) => {
                    const u = profileMap[id] || { id, name: "ShakilHub User" };
                    return (
                      <View key={id} style={styles.personRow}>
                        <TouchableOpacity onPress={() => openProfile(id)}>
                          <Avatar name={u.name} size={52} uri={u.avatar_url} online={isOnline(id)} />
                        </TouchableOpacity>
                        <View style={styles.personInfo}>
                          <TouchableOpacity onPress={() => openProfile(id)}>
                            <Text style={styles.personName}>{u.name}</Text>
                          </TouchableOpacity>
                        </View>
                        {id !== me ? (
                          <TouchableOpacity style={styles.mMsgBtn} onPress={() => openChat({ id, name: u.name })}>
                            <Text style={styles.primaryBtnText}>Message</Text>
                          </TouchableOpacity>
                        ) : null}
                      </View>
                    );
                  })
                )}
              </View>
            );
          }
          return list.length === 0 ? (
            <View style={styles.emptyFeed}><Text style={styles.emptyText}>এখনো কোনো Post নেই।</Text></View>
          ) : (
            list.map(renderPost)
          );
        })()}
      </>
    );
  };

  // ---------- LOADING ----------
  if (authLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={BLUE} />
        <Text style={styles.loadingText}>ShakilHub Loading...</Text>
      </View>
    );
  }

  // ---------- SET NEW PASSWORD (after reset link) ----------
  if (session && recovery) {
    return (
      <View style={styles.authContainer}>
        <ScrollView contentContainerStyle={styles.authScroll} keyboardShouldPersistTaps="handled">
          <Image source={LOGO} style={styles.authLogoImg} resizeMode="contain" />
          <View style={[styles.authCard, { marginTop: 24 }]}>
            <Text style={styles.authTitle}>নতুন Password দাও</Text>
            <Text style={styles.authSubtitle}>তোমার অ্যাকাউন্টের জন্য নতুন Password বানাও</Text>
            {notice ? (
              <Text style={[styles.notice, noticeType === "error" ? styles.errorNotice : styles.successNotice]}>{notice}</Text>
            ) : null}
            <TextInput style={styles.input} placeholder="New password" value={recoveryPw} onChangeText={setRecoveryPw} secureTextEntry />
            <TextInput style={styles.input} placeholder="Confirm new password" value={recoveryPw2} onChangeText={setRecoveryPw2} secureTextEntry />
            <TouchableOpacity style={styles.loginButton} onPress={saveRecoveryPassword} disabled={loading}>
              {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Save Password</Text>}
            </TouchableOpacity>
          </View>
        </ScrollView>
      </View>
    );
  }

  // ---------- LOGIN SCREEN ----------
  if (!session) {
    return (
      <View style={styles.authContainer}>
        <StatusBar barStyle="dark-content" />
        <ScrollView contentContainerStyle={styles.authScroll} keyboardShouldPersistTaps="handled">
          <Image source={LOGO} style={styles.authLogoImg} resizeMode="contain" />
          <Text style={styles.tagline}>Connect, Share & Grow 🌎</Text>

          {resetMode ? (
            <View style={styles.authCard}>
              <Text style={styles.authTitle}>Password Reset</Text>
              <Text style={styles.authSubtitle}>তোমার Email দাও, Reset লিংক পাঠানো হবে</Text>
              {notice ? (
                <Text style={[styles.notice, noticeType === "error" ? styles.errorNotice : styles.successNotice]}>{notice}</Text>
              ) : null}
              <TextInput
                style={styles.input}
                placeholder="Email"
                value={email}
                onChangeText={setEmail}
                autoCapitalize="none"
                autoCorrect={false}
              />
              <TouchableOpacity style={styles.loginButton} onPress={sendResetLink} disabled={loading}>
                {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Send reset link</Text>}
              </TouchableOpacity>
              <TouchableOpacity style={{ alignItems: "center", marginTop: 14 }} onPress={() => { setResetMode(false); setNotice(""); }}>
                <Text style={{ color: BLUE, fontWeight: "bold" }}>← Back to Login</Text>
              </TouchableOpacity>
              <Text style={{ color: "#8A8D91", fontSize: 12, textAlign: "center", marginTop: 12 }}>
                মোবাইল নাম্বার দিয়ে খোলা অ্যাকাউন্টে Reset কাজ করে না।
              </Text>
            </View>
          ) : otpStep ? (
            <View style={styles.authCard}>
              <Text style={styles.authTitle}>Verify your Email</Text>
              <Text style={styles.authSubtitle}>
                {email.trim().toLowerCase()} এ পাঠানো কোডটি লেখো
              </Text>

              {notice ? (
                <Text style={[styles.notice, noticeType === "error" ? styles.errorNotice : styles.successNotice]}>
                  {notice}
                </Text>
              ) : null}

              <TextInput
                style={[styles.input, { textAlign: "center", fontSize: 22, letterSpacing: 6 }]}
                placeholder="------"
                value={otpCode}
                onChangeText={(v) => setOtpCode(v.replace(/[^0-9]/g, ""))}
                keyboardType="number-pad"
                maxLength={8}
              />

              <TouchableOpacity style={styles.loginButton} onPress={verifyEmailOtp} disabled={loading}>
                {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>Verify & Create Account</Text>}
              </TouchableOpacity>

              <TouchableOpacity style={[styles.switchButton, { backgroundColor: "#E4E6EB" }]} onPress={resendEmailOtp} disabled={loading}>
                <Text style={[styles.switchText, { color: "#050505" }]}>Resend code</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={{ alignItems: "center", marginTop: 14 }}
                onPress={() => { setOtpStep(false); setOtpCode(""); setNotice(""); }}
              >
                <Text style={{ color: BLUE, fontWeight: "bold" }}>← Back</Text>
              </TouchableOpacity>
            </View>
          ) : (
          <View style={styles.authCard}>
            <Text style={styles.authTitle}>{mode === "login" ? "Welcome Back!" : "Create Account"}</Text>
            <Text style={styles.authSubtitle}>
              {mode === "login" ? "Login to your ShakilHub account" : "Join the ShakilHub community"}
            </Text>

            {notice ? (
              <Text style={[styles.notice, noticeType === "error" ? styles.errorNotice : styles.successNotice]}>
                {notice}
              </Text>
            ) : null}

            {mode === "signup" && (
              <TextInput style={styles.input} placeholder="Full Name" value={name} onChangeText={setName} autoCapitalize="words" />
            )}

            <TextInput
              style={styles.input}
              placeholder="Email or Mobile number"
              value={email}
              onChangeText={setEmail}
              autoCapitalize="none"
              autoCorrect={false}
            />

            <TextInput style={styles.input} placeholder="Password" value={password} onChangeText={setPassword} secureTextEntry />

            <TouchableOpacity style={styles.loginButton} onPress={handleAuth} disabled={loading}>
              {loading ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.buttonText}>{mode === "login" ? "Login" : "Sign Up"}</Text>
              )}
            </TouchableOpacity>

            {mode === "login" ? (
              <TouchableOpacity style={{ alignItems: "center", marginTop: 14 }} onPress={() => { setNotice(""); setResetMode(true); }}>
                <Text style={{ color: BLUE, fontWeight: "bold" }}>Forgot password?</Text>
              </TouchableOpacity>
            ) : null}

            <TouchableOpacity
              style={styles.switchButton}
              onPress={() => { setNotice(""); setMode(mode === "login" ? "signup" : "login"); }}
            >
              <Text style={styles.switchText}>
                {mode === "login" ? "Create New Account" : "Already have an account? Login"}
              </Text>
            </TouchableOpacity>
          </View>
          )}

          <Text style={styles.footer}>ShakilHub © 2026</Text>
        </ScrollView>
      </View>
    );
  }

  // ---------- GROUP CHAT ROOM ----------
  if (showMessenger && groupChat) {
    const g = groups.find((x) => x.id === groupChat);
    const gMsgs = groupMsgs.filter((m) => m.group_id === groupChat);
    const gMembers = groupMembers.filter((m) => m.group_id === groupChat);

    return (
      <KeyboardAvoidingView style={styles.app} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <StatusBar barStyle="dark-content" />
        <View style={styles.messengerWrap}>
          <View style={styles.chatHeader}>
            <TouchableOpacity style={styles.backButton} onPress={() => { setGroupChat(null); setShowGroupInfo(false); }}>
              <Ionicons name="arrow-back" size={24} color={BLUE} />
            </TouchableOpacity>
            <View style={styles.grpIcon}>
              <Ionicons name="people" size={22} color="#fff" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.chatTitle} numberOfLines={1}>{g ? g.name : "Group"}</Text>
              <Text style={styles.chatStatus}>{gMembers.length} members</Text>
            </View>
            <TouchableOpacity style={styles.hdrCall} onPress={() => setShowGroupInfo(true)}>
              <Ionicons name="information-circle" size={26} color={BLUE} />
            </TouchableOpacity>
          </View>

          {noticeBar}

          <ScrollView
            ref={groupScrollRef}
            style={styles.chatScroll}
            contentContainerStyle={styles.chatContent}
            onContentSizeChange={() => groupScrollRef.current?.scrollToEnd({ animated: false })}
          >
            {gMsgs.length === 0 ? (
              <View style={styles.chatEmpty}>
                <View style={styles.grpIconBig}>
                  <Ionicons name="people" size={32} color="#fff" />
                </View>
                <Text style={styles.chatEmptyName}>{g ? g.name : "Group"}</Text>
                <Text style={styles.emptyText}>গ্রুপে প্রথম মেসেজটি তুমি পাঠাও।</Text>
              </View>
            ) : null}

            {gMsgs.map((m) => {
              const mine = m.sender_id === me;
              const who = profileMap[m.sender_id];
              const sticker = m.media_type === "sticker";
              return (
                <View key={m.id} style={[styles.bubbleRow, mine && styles.bubbleRowMine]}>
                  {!mine ? (
                    <View style={{ marginRight: 6, alignSelf: "flex-end" }}>
                      <Avatar name={who?.name} size={28} uri={who?.avatar_url} />
                    </View>
                  ) : null}
                  <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleTheirs, sticker && { backgroundColor: "transparent" }]}>
                    {!mine ? <Text style={styles.grpName}>{who?.name || "ShakilHub User"}</Text> : null}
                    {m.media_type === "image" ? (
                      <ChatImage url={m.media_url} style={styles.chatImage} />
                    ) : null}
                    {m.media_type === "video" ? <ChatVideo url={m.media_url} style={styles.chatVideo} /> : null}
                    {sticker ? (
                      <Text style={{ fontSize: 56 }}>{m.content}</Text>
                    ) : m.content ? (
                      <Text style={[styles.bubbleText, mine && styles.bubbleTextMine]}>{m.content}</Text>
                    ) : null}
                    <Text style={[styles.bubbleTime, mine && !sticker && styles.bubbleTimeMine]}>{formatClock(m.created_at)}</Text>
                  </View>
                </View>
              );
            })}
          </ScrollView>

          <View style={styles.chatInputBar}>
            <TouchableOpacity style={styles.sendButton} onPress={sendGroupMedia} disabled={groupSending}>
              <Ionicons name="image" size={25} color={BLUE} />
            </TouchableOpacity>
            <View style={styles.chatInputWrap}>
              <TextInput
                style={styles.chatInputInner}
                placeholder="Aa"
                placeholderTextColor="#65676B"
                value={groupInput}
                onChangeText={setGroupInput}
                onSubmitEditing={sendGroupText}
                returnKeyType="send"
              />
            </View>
            {groupSending ? (
              <ActivityIndicator color={BLUE} style={{ padding: 6 }} />
            ) : (
              <TouchableOpacity style={styles.sendButton} onPress={groupInput.trim() ? sendGroupText : sendGroupLike}>
                <Ionicons name={groupInput.trim() ? "send" : "thumbs-up"} size={groupInput.trim() ? 24 : 26} color={BLUE} />
              </TouchableOpacity>
            )}
          </View>
        </View>

        {callOverlay}

        {showGroupInfo ? (
          <View style={styles.mmOverlay}>
            <Pressable style={styles.mmBackdrop} onPress={() => setShowGroupInfo(false)} />
            <View style={[styles.mmCard, { maxHeight: "75%", padding: 14 }]}>
              <Text style={styles.sectionTitle}>{g ? g.name : "Group"}</Text>
              <Text style={styles.chatStatus}>{gMembers.length} members</Text>
              <ScrollView style={{ marginTop: 8 }}>
                {gMembers.map((mem) => {
                  const u = profileMap[mem.user_id] || { name: "ShakilHub User" };
                  return (
                    <View key={mem.user_id} style={styles.personRow}>
                      <Avatar name={u.name} size={42} uri={u.avatar_url} online={isOnline(mem.user_id)} />
                      <View style={styles.personInfo}>
                        <Text style={styles.personName}>{mem.user_id === me ? "You" : u.name}</Text>
                      </View>
                      {mem.role === "admin" ? <Text style={styles.mmHint}>Admin</Text> : null}
                    </View>
                  );
                })}
              </ScrollView>
              <TouchableOpacity style={styles.mmRow} onPress={leaveGroup}>
                <Ionicons name="exit-outline" size={22} color="#E41E3F" />
                <Text style={[styles.mmRowText, { color: "#E41E3F" }]}>Leave group</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}
      </KeyboardAvoidingView>
    );
  }

  // ---------- MESSENGER: CHAT ROOM ----------
  if (showMessenger && chatUser) {
    return (
      <KeyboardAvoidingView style={styles.app} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <StatusBar barStyle="dark-content" />
        <View style={styles.messengerWrap}>
          <View style={styles.chatHeader}>
            <TouchableOpacity style={styles.backButton} onPress={() => setChatUser(null)}>
              <Ionicons name="arrow-back" size={24} color={BLUE} />
            </TouchableOpacity>
            <Avatar name={chatUser.name} size={40} uri={avatarOf(chatUser.id)} online={isOnline(chatUser.id)} />
            <View style={{ flex: 1 }}>
              <Text style={styles.chatTitle} numberOfLines={1}>{chatUser.name}{profileMap[chatUser.id]?.verified ? <Text style={styles.verifiedMark}> ✔</Text> : null}</Text>
              {activeText(chatUser.id) ? (
                <Text style={[styles.chatStatus, isOnline(chatUser.id) && styles.chatStatusOn]}>
                  {activeText(chatUser.id)}
                </Text>
              ) : null}
            </View>
            <TouchableOpacity style={styles.hdrCall} onPress={() => startCall("audio")}>
              <Ionicons name="call" size={22} color={BLUE} />
            </TouchableOpacity>
            <TouchableOpacity style={styles.hdrCall} onPress={() => startCall("video")}>
              <Ionicons name="videocam" size={25} color={BLUE} />
            </TouchableOpacity>
            <TouchableOpacity style={styles.hdrCall} onPress={() => { setConfirmClear(false); setChatMenu(true); }}>
              <Ionicons name="ellipsis-vertical" size={22} color={BLUE} />
            </TouchableOpacity>
          </View>

          {chatSearch !== null ? (
            <View style={styles.chatSearchBar}>
              <Ionicons name="search" size={18} color="#65676B" />
              <TextInput
                style={styles.chatSearchInput}
                placeholder="Search in conversation"
                placeholderTextColor="#65676B"
                value={chatSearch}
                onChangeText={setChatSearch}
                autoFocus
              />
              <TouchableOpacity onPress={() => setChatSearch(null)}>
                <Ionicons name="close" size={20} color="#65676B" />
              </TouchableOpacity>
            </View>
          ) : null}

          {noticeBar}

          <ScrollView
            ref={chatScrollRef}
            style={styles.chatScroll}
            contentContainerStyle={styles.chatContent}
            onContentSizeChange={() => chatScrollRef.current?.scrollToEnd({ animated: false })}
          >
            {chatMessages.length === 0 ? (
              <View style={styles.chatEmpty}>
                <Avatar name={chatUser.name} size={72} uri={avatarOf(chatUser.id)} />
                <Text style={styles.chatEmptyName}>{chatUser.name}</Text>
                <Text style={styles.emptyText}>একটি মেসেজ পাঠিয়ে কথা শুরু করো।</Text>
              </View>
            ) : null}

            {(chatSearch
              ? chatMessages.filter((x) => !x.deleted && (x.content || "").toLowerCase().includes(chatSearch.toLowerCase()))
              : chatMessages
            ).map((m) => {
              const mine = m.sender_id === me;
              const rs = reactions.filter((r) => r.message_id === m.id);
              const uniq = Array.from(new Set(rs.map((r) => r.emoji)));
              const orig = m.reply_to ? allMessages.find((x) => String(x.id) === String(m.reply_to)) : null;
              const isSticker = m.media_type === "sticker";

              if (m.deleted) {
                return (
                  <View key={m.id} style={[styles.bubbleRow, mine && styles.bubbleRowMine]}>
                    <View style={styles.bubbleDeleted}>
                      <Text style={styles.bubbleDeletedText}>
                        {mine ? "You unsent a message" : chatUser.name + " unsent a message"}
                      </Text>
                    </View>
                  </View>
                );
              }

              const moreBtn = (
                <TouchableOpacity style={styles.moreMsg} onPress={() => setMsgMenu(m)}>
                  <Ionicons name="ellipsis-horizontal" size={18} color="#8A8D91" />
                </TouchableOpacity>
              );

              return (
                <View key={m.id}>
                  <View style={[styles.bubbleRow, mine && styles.bubbleRowMine, rs.length > 0 && { marginBottom: 16 }]}>
                    {mine ? moreBtn : null}
                    <Pressable
                      onLongPress={() => setMsgMenu(m)}
                      delayLongPress={300}
                      style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleTheirs, isSticker && styles.bubbleSticker]}
                    >
                      {m.forwarded ? (
                        <Text style={[styles.fwdText, mine && { color: "#D6E6FF" }]}>↪ Forwarded</Text>
                      ) : null}
                      {m.reply_to ? (
                        <View style={[styles.quoteBox, mine && styles.quoteBoxMine]}>
                          <Text style={[styles.quoteName, mine && { color: "#D6E6FF" }]}>
                            {orig ? (orig.sender_id === me ? "You" : chatUser.name) : "Message"}
                          </Text>
                          <Text style={[styles.quoteText, mine && { color: "#fff" }]} numberOfLines={2}>
                            {orig ? previewOf(orig) : "Original message"}
                          </Text>
                        </View>
                      ) : null}

                      {m.media_type === "image" ? (
                        <ChatImage url={m.media_url} style={styles.chatImage} />
                      ) : null}
                      {m.media_type === "video" ? <ChatVideo url={m.media_url} style={styles.chatVideo} /> : null}
                      {m.media_type === "audio" ? <ChatVoice url={m.media_url} mine={mine} /> : null}
                      {isSticker ? <Text style={styles.stickerText}>{m.content}</Text> : null}
                      {m.media_type === "location" ? (
                        <TouchableOpacity onPress={() => Linking.openURL("https://www.google.com/maps?q=" + m.content)}>
                          <Text style={[styles.bubbleText, mine && styles.bubbleTextMine]}>📍 Shared location</Text>
                          <Text style={[styles.fileSub, mine && { color: "#D6E6FF" }]}>Tap to open map</Text>
                        </TouchableOpacity>
                      ) : null}
                      {m.media_type === "file" ? (
                        <TouchableOpacity
                          style={styles.fileCard}
                          onPress={async () => {
                            const u = await signChatUrl(m.media_url);
                            if (u) Linking.openURL(u);
                            else showMessage("ফাইল খোলা যায়নি", "error");
                          }}
                        >
                          <Ionicons name="document" size={26} color={mine ? "#fff" : BLUE} />
                          <View style={{ flex: 1 }}>
                            <Text style={[styles.bubbleText, mine && styles.bubbleTextMine]} numberOfLines={2}>{m.content}</Text>
                            <Text style={[styles.fileSub, mine && { color: "#D6E6FF" }]}>Tap to open</Text>
                          </View>
                        </TouchableOpacity>
                      ) : null}
                      {m.content && !["sticker", "location", "file"].includes(m.media_type) ? (
                        <Text style={[styles.bubbleText, mine && styles.bubbleTextMine]}>{m.content}</Text>
                      ) : null}

                      <Text style={[styles.bubbleTime, mine && styles.bubbleTimeMine]}>
                        {formatClock(m.created_at)}
                        {m.edited_at ? " · Edited" : ""}
                      </Text>
                      {rs.length > 0 ? (
                        <View style={[styles.reactBadge, mine ? { left: -8 } : { right: -8 }]}>
                          <Text style={styles.reactBadgeText}>
                            {uniq.join("")}
                            {rs.length > 1 ? " " + rs.length : ""}
                          </Text>
                        </View>
                      ) : null}
                    </Pressable>
                    {!mine ? moreBtn : null}
                  </View>
                  {mine && m.id === lastMineId ? (
                    <Text style={styles.seenText}>{m.read ? "Seen ✓✓" : "Sent ✓"}</Text>
                  ) : null}
                </View>
              );
            })}

            {peerTyping ? (
              <View style={styles.typingRow}>
                <Text style={styles.typingText}>{chatUser.name} is typing…</Text>
              </View>
            ) : null}
          </ScrollView>

          {editingMsg ? (
            <View style={styles.editBar}>
              <Ionicons name="create-outline" size={18} color={BLUE} />
              <Text style={styles.editBarText} numberOfLines={1}>Editing: {editingMsg.content}</Text>
              <TouchableOpacity onPress={cancelEdit}>
                <Ionicons name="close" size={20} color="#65676B" />
              </TouchableOpacity>
            </View>
          ) : null}

          {replyMsg ? (
            <View style={styles.editBar}>
              <Ionicons name="return-up-back" size={18} color={BLUE} />
              <Text style={styles.editBarText} numberOfLines={1}>
                Replying to {replyMsg.sender_id === me ? "yourself" : chatUser.name}: {previewOf(replyMsg)}
              </Text>
              <TouchableOpacity onPress={() => setReplyMsg(null)}>
                <Ionicons name="close" size={20} color="#65676B" />
              </TouchableOpacity>
            </View>
          ) : null}

          {showEmoji && !recording ? (
            <View style={styles.panelWrap}>
              <View style={styles.panelTabs}>
                {[["emoji", "Emoji"], ["sticker", "Stickers"], ["more", "More"]].map(([k, label]) => (
                  <TouchableOpacity key={k} style={[styles.panelTab, panelTab === k && styles.panelTabOn]} onPress={() => setPanelTab(k)}>
                    <Text style={[styles.panelTabText, panelTab === k && { color: BLUE }]}>{label}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              {panelTab === "emoji" ? (
                <View style={styles.emojiPanelInner}>
                  {CHAT_EMOJIS.map((e) => (
                    <TouchableOpacity key={e} style={styles.emojiBtn} onPress={() => setChatInput((t) => t + e)}>
                      <Text style={styles.emojiText}>{e}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              ) : null}

              {panelTab === "sticker" ? (
                <View style={styles.emojiPanelInner}>
                  {STICKERS.map((e) => (
                    <TouchableOpacity key={e} style={styles.stickerBtn} onPress={() => sendSticker(e)}>
                      <Text style={styles.stickerPick}>{e}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              ) : null}

              {panelTab === "more" ? (
                <View style={styles.moreRowPanel}>
                  <TouchableOpacity style={styles.moreItem} onPress={sendLocation}>
                    <Ionicons name="location" size={28} color="#E41E3F" />
                    <Text style={styles.moreItemText}>Location</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.moreItem} onPress={sendFile}>
                    <Ionicons name="document-attach" size={28} color={BLUE} />
                    <Text style={styles.moreItemText}>File</Text>
                  </TouchableOpacity>
                </View>
              ) : null}
            </View>
          ) : null}

          <View style={styles.chatInputBar}>
            {recording ? (
              <>
                <TouchableOpacity style={styles.sendButton} onPress={() => stopRecording(false)}>
                  <Ionicons name="trash" size={24} color="#E41E3F" />
                </TouchableOpacity>
                <View style={styles.recBox}>
                  <View style={styles.recDot} />
                  <Text style={styles.recText}>
                    Recording… {Math.floor(recSeconds / 60)}:{String(recSeconds % 60).padStart(2, "0")}
                  </Text>
                </View>
                <TouchableOpacity style={styles.sendButton} onPress={() => stopRecording(true)}>
                  <Ionicons name="send" size={24} color={BLUE} />
                </TouchableOpacity>
              </>
            ) : (
              <>
                <TouchableOpacity style={styles.sendButton} onPress={startRecording} disabled={sendingMedia}>
                  <Ionicons name="mic" size={25} color={BLUE} />
                </TouchableOpacity>
                <TouchableOpacity style={styles.sendButton} onPress={sendChatMedia} disabled={sendingMedia}>
                  <Ionicons name="image" size={25} color={BLUE} />
                </TouchableOpacity>
                <View style={styles.chatInputWrap}>
                  <TextInput
                    style={styles.chatInputInner}
                    placeholder="Aa"
                    placeholderTextColor="#65676B"
                    value={chatInput}
                    onChangeText={(v) => { setChatInput(v); notifyTyping(v); }}
                    onSubmitEditing={sendMessage}
                    returnKeyType="send"
                  />
                  <TouchableOpacity onPress={() => setShowEmoji((v) => !v)}>
                    <Ionicons name="happy" size={24} color={BLUE} />
                  </TouchableOpacity>
                </View>
                {sendingMedia ? (
                  <ActivityIndicator color={BLUE} style={{ padding: 6 }} />
                ) : chatInput.trim() ? (
                  <TouchableOpacity style={styles.sendButton} onPress={sendMessage}>
                    <Ionicons name="send" size={24} color={BLUE} />
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    style={styles.sendButton}
                    onPress={() => insertMessage({ content: "👍" }).catch((e) => showMessage("পাঠানো যায়নি: " + e.message, "error"))}
                  >
                    <Ionicons name="thumbs-up" size={26} color={BLUE} />
                  </TouchableOpacity>
                )}
              </>
            )}
          </View>
        </View>

        {callOverlay}

        {/* CHAT MENU: search / mute / delete chat */}
        {chatMenu && chatUser ? (
          <View style={styles.mmOverlay}>
            <Pressable style={styles.mmBackdrop} onPress={() => setChatMenu(false)} />
            <View style={styles.mmCard}>
              <TouchableOpacity style={styles.mmRow} onPress={() => { setChatMenu(false); setChatSearch(""); }}>
                <Ionicons name="search" size={22} color="#050505" />
                <Text style={styles.mmRowText}>Search in conversation</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.mmRow}
                onPress={() => { savePref(chatUser.id, { muted: !prefs[chatUser.id]?.muted }); setChatMenu(false); }}
              >
                <Ionicons name={prefs[chatUser.id]?.muted ? "notifications" : "notifications-off"} size={22} color="#050505" />
                <Text style={styles.mmRowText}>{prefs[chatUser.id]?.muted ? "Unmute chat" : "Mute chat"}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.mmRow}
                onPress={() => {
                  if (!confirmClear) { setConfirmClear(true); return; }
                  savePref(chatUser.id, { cleared_at: new Date().toISOString() });
                  setChatMenu(false);
                  showMessage("Chat মুছে ফেলা হয়েছে (শুধু তোমার কাছ থেকে)", "success");
                }}
              >
                <Ionicons name="trash-outline" size={22} color="#E41E3F" />
                <Text style={[styles.mmRowText, { color: "#E41E3F" }]}>
                  {confirmClear ? "নিশ্চিত? আবার চাপো" : "Delete chat"}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}

        {/* FORWARD PICKER */}
        {forwardMsg ? (
          <View style={styles.mmOverlay}>
            <Pressable style={styles.mmBackdrop} onPress={() => setForwardMsg(null)} />
            <View style={[styles.mmCard, { maxHeight: "70%" }]}>
              <Text style={styles.fwdTitle}>Forward to…</Text>
              <ScrollView>
                {otherPeople.length === 0 ? (
                  <Text style={styles.emptyText}>কেউ নেই।</Text>
                ) : (
                  otherPeople.map((u) => (
                    <TouchableOpacity key={u.id} style={styles.personRow} onPress={() => forwardTo(u)}>
                      <View style={{ paddingHorizontal: 14 }}>
                        <Avatar name={u.name} size={40} uri={u.avatar_url} />
                      </View>
                      <View style={styles.personInfo}>
                        <Text style={styles.personName}>{u.name}</Text>
                      </View>
                      <Text style={{ color: BLUE, fontWeight: "bold", paddingRight: 16 }}>Send</Text>
                    </TouchableOpacity>
                  ))
                )}
              </ScrollView>
            </View>
          </View>
        ) : null}

        {/* MESSAGE MENU: react / edit / unsend */}
        {msgMenu ? (
          <View style={styles.mmOverlay}>
            <Pressable style={styles.mmBackdrop} onPress={() => setMsgMenu(null)} />
            <View style={styles.mmCard}>
              <View style={styles.mmReacts}>
                {MSG_REACTIONS.map((e) => {
                  const on = reactions.find((r) => r.message_id === msgMenu.id && r.user_id === me)?.emoji === e;
                  return (
                    <TouchableOpacity
                      key={e}
                      style={[styles.mmEmoji, on && styles.mmEmojiOn]}
                      onPress={() => reactToMessage(msgMenu, e)}
                    >
                      <Text style={{ fontSize: 28 }}>{e}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {!msgMenu.deleted ? (
                <>
                  <TouchableOpacity style={styles.mmRow} onPress={() => { setReplyMsg(msgMenu); setMsgMenu(null); }}>
                    <Ionicons name="return-up-back-outline" size={22} color="#050505" />
                    <Text style={styles.mmRowText}>Reply</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.mmRow} onPress={() => { setForwardMsg(msgMenu); setMsgMenu(null); }}>
                    <Ionicons name="arrow-redo-outline" size={22} color="#050505" />
                    <Text style={styles.mmRowText}>Forward</Text>
                  </TouchableOpacity>
                </>
              ) : null}

              {msgMenu.sender_id === me && !msgMenu.deleted ? (
                <>
                  {msgMenu.content && !msgMenu.media_type ? (
                    <TouchableOpacity
                      style={styles.mmRow}
                      onPress={() =>
                        canEdit(msgMenu)
                          ? startEdit(msgMenu)
                          : showMessage("৫ মিনিট পার হয়ে গেছে, আর Edit করা যায় না", "error")
                      }
                    >
                      <Ionicons name="create-outline" size={22} color="#050505" />
                      <Text style={styles.mmRowText}>Edit</Text>
                      <Text style={styles.mmHint}>{canEdit(msgMenu) ? "৫ মিনিটের মধ্যে" : "সময় শেষ"}</Text>
                    </TouchableOpacity>
                  ) : null}

                  <TouchableOpacity style={styles.mmRow} onPress={() => unsendMessage(msgMenu)}>
                    <Ionicons name="trash-outline" size={22} color="#E41E3F" />
                    <Text style={[styles.mmRowText, { color: "#E41E3F" }]}>Unsend</Text>
                  </TouchableOpacity>
                </>
              ) : null}
            </View>
          </View>
        ) : null}
      </KeyboardAvoidingView>
    );
  }

  // ---------- MESSENGER: HOME (chats / people / notifications / menu) ----------
  if (showMessenger) {
    const q = mSearch.trim().toLowerCase();
    const myNote = noteOf(me);
    const goProfile = (uid) => { setShowMessenger(false); setChatUser(null); openProfile(uid); };
    const isReq = (cid) =>
      !visibleMessages.some((m) => m.sender_id === me && m.receiver_id === cid) &&
      friendStatus(cid).state !== "friends" &&
      !iFollow(cid);

    const chatItems = conversations.map((c) => ({
      kind: "chat", key: "c" + c.id, id: c.id, user: c.user, name: c.user.name || "", last: c.last,
      time: c.last.created_at, unread: c.unread,
      pinned: !!prefs[c.id]?.pinned, muted: !!prefs[c.id]?.muted, archived: !!prefs[c.id]?.archived,
      request: isReq(c.id),
    }));
    const groupItems = groups.map((gr) => {
      const last = groupMsgs.filter((m) => m.group_id === gr.id).slice(-1)[0];
      return {
        kind: "group", key: "g" + gr.id, id: gr.id, gr, name: gr.name || "Group", last,
        time: last ? last.created_at : gr.created_at || new Date(0).toISOString(),
        unread: 0, pinned: false, muted: false, archived: false, request: false,
      };
    });

    let items = [...chatItems, ...groupItems];
    if (mFilter === "archived") items = items.filter((i) => i.archived);
    else {
      items = items.filter((i) => !i.archived);
      if (mFilter === "unread") items = items.filter((i) => i.unread > 0 && !i.request);
      else if (mFilter === "groups") items = items.filter((i) => i.kind === "group");
      else if (mFilter === "requests") items = items.filter((i) => i.request);
      else items = items.filter((i) => !i.request);
    }
    if (q) items = items.filter((i) => i.name.toLowerCase().includes(q));
    items.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || new Date(b.time) - new Date(a.time));

    const requestCount = chatItems.filter((i) => i.request && !i.archived).length;
    const stripPeople = [...otherPeople].sort((x, y) => (isOnline(y.id) ? 1 : 0) - (isOnline(x.id) ? 1 : 0)).slice(0, 20);
    const inChats = new Set(chatItems.map((i) => i.id));
    const morePeople = q ? otherPeople.filter((pp) => (pp.name || "").toLowerCase().includes(q) && !inChats.has(pp.id)) : [];
    const chips = [
      ["all", "All"], ["unread", "Unread"], ["groups", "Groups"],
      ["requests", "Requests" + (requestCount ? " " + requestCount : "")], ["archived", "Archived"],
    ];
    const tabs = [
      ["chats", "chatbubble", "chatbubble-outline", "Chats", unreadTotal],
      ["people", "people", "people-outline", "People", incomingReqs.length],
      ["notifs", "notifications", "notifications-outline", "Notifications", 0],
      ["menu", "menu", "menu-outline", "Menu", 0],
    ];
    const composeList = composeSearch.trim()
      ? otherPeople.filter((pp) => (pp.name || "").toLowerCase().includes(composeSearch.trim().toLowerCase()))
      : otherPeople;

    return (
      <View style={styles.app}>
        <StatusBar barStyle="dark-content" />
        {callOverlay}
        <View style={styles.messengerWrap}>
          <View style={styles.mHeader}>
            <TouchableOpacity style={styles.backButton} onPress={() => setShowMessenger(false)}>
              <Ionicons name="arrow-back" size={24} color="#050505" />
            </TouchableOpacity>
            <Text style={styles.mTitle}>
              {mTab === "chats" ? "messenger" : mTab === "people" ? "People" : mTab === "notifs" ? "Notifications" : "Menu"}
            </Text>
            <View style={{ flex: 1 }} />
            <TouchableOpacity style={styles.mIconBtn} onPress={() => { setComposeSearch(""); setShowCompose(true); }}>
              <Ionicons name="create-outline" size={22} color="#050505" />
            </TouchableOpacity>
            <TouchableOpacity style={styles.mIconBtn} onPress={() => setShowNewGroup(true)}>
              <Ionicons name="people" size={21} color="#050505" />
            </TouchableOpacity>
          </View>

          {noticeBar}

          {/* ---------------- CHATS ---------------- */}
          {mTab === "chats" ? (
            <ScrollView keyboardShouldPersistTaps="handled">
              <View style={styles.mSearchBar}>
                <Ionicons name="search" size={20} color="#65676B" />
                <TextInput
                  style={styles.mSearchInput}
                  placeholder="Search"
                  placeholderTextColor="#65676B"
                  value={mSearch}
                  onChangeText={setMSearch}
                />
                {mSearch ? (
                  <TouchableOpacity onPress={() => setMSearch("")}>
                    <Ionicons name="close-circle" size={18} color="#8A8D91" />
                  </TouchableOpacity>
                ) : null}
              </View>

              {!q ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.mStrip}>
                  <View style={styles.mStoryItem}>
                    <TouchableOpacity
                      style={styles.mNoteBubble}
                      onPress={() => { setNoteText(myNote); setNoteEdit(true); }}
                    >
                      <Text style={styles.mNoteText} numberOfLines={2}>{myNote || "Add note"}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      onPress={() => { setStoryFromMessenger(true); setShowMessenger(false); setCreating(true); }}
                    >
                      <Avatar name={userName} size={60} uri={avatarOf(me)} />
                      <View style={styles.mAddPlus}>
                        <Ionicons name="add" size={16} color="#fff" />
                      </View>
                    </TouchableOpacity>
                    <Text style={styles.mStoryName} numberOfLines={1}>Add story</Text>
                  </View>

                  {stripPeople.map((pp) => {
                    const hasStory = storyGroups.some((g) => g.uid === pp.id);
                    const note = noteOf(pp.id);
                    return (
                      <View key={pp.id} style={styles.mStoryItem}>
                        {note ? (
                          <TouchableOpacity style={styles.mNoteBubble} onPress={() => openChat(pp)}>
                            <Text style={styles.mNoteText} numberOfLines={2}>{note}</Text>
                          </TouchableOpacity>
                        ) : (
                          <View style={styles.mNoteSpacer} />
                        )}
                        <TouchableOpacity
                          onPress={() => {
                            if (hasStory) {
                              setStoryFromMessenger(true);
                              setShowMessenger(false);
                              setActiveTab("home");
                              openStory(pp.id);
                            } else openChat(pp);
                          }}
                        >
                          <View style={[styles.mRing, hasStory && styles.mRingOn]}>
                            <Avatar name={pp.name} size={hasStory ? 54 : 60} uri={pp.avatar_url} online={isOnline(pp.id)} />
                          </View>
                        </TouchableOpacity>
                        <Text style={styles.mStoryName} numberOfLines={1}>{(pp.name || "").split(" ")[0]}</Text>
                      </View>
                    );
                  })}
                </ScrollView>
              ) : null}

              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.mChips}>
                {chips.map(([k, label]) => (
                  <TouchableOpacity
                    key={k}
                    style={[styles.mChip, mFilter === k && styles.mChipOn]}
                    onPress={() => setMFilter(k)}
                  >
                    <Text style={[styles.mChipText, mFilter === k && styles.mChipTextOn]}>{label}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              {items.length === 0 && morePeople.length === 0 ? (
                <View style={styles.emptyFeed}>
                  <Ionicons name="chatbubbles-outline" size={48} color={BLUE} />
                  <Text style={styles.emptyTitle}>
                    {mFilter === "archived" ? "No archived chats" : mFilter === "requests" ? "No message requests" : mFilter === "unread" ? "No unread chats" : "No chats yet"}
                  </Text>
                  <Text style={styles.emptyText}>
                    {otherPeople.length > 0
                      ? "উপরের কারো ছবিতে চাপ দিয়ে বা ✏️ চেপে চ্যাট শুরু করো।"
                      : "এখনো কেউ নেই। বন্ধুদের ShakilHub এ Sign Up করতে বলো।"}
                  </Text>
                </View>
              ) : null}

              {items.map((i) => {
                const isGroup = i.kind === "group";
                const preview = isGroup
                  ? !i.last
                    ? "নতুন গ্রুপ"
                    : (i.last.sender_id === me ? "You: " : ((profileMap[i.last.sender_id]?.name || "").split(" ")[0] + ": ")) +
                      (i.last.media_type === "image" ? "sent a photo." : i.last.media_type === "video" ? "sent a video." : i.last.content)
                  : listPreview(i.last);
                return (
                  <TouchableOpacity
                    key={i.key}
                    style={styles.convoRow}
                    onPress={() => (isGroup ? setGroupChat(i.id) : openChat(i.user))}
                    onLongPress={() => { setConfirmClear(false); setConvoMenu(i); }}
                    delayLongPress={350}
                  >
                    {isGroup ? (
                      <View style={styles.grpIconBig}>
                        <Ionicons name="people" size={26} color="#fff" />
                      </View>
                    ) : (
                      <Avatar name={i.name} size={56} uri={i.user.avatar_url} online={isOnline(i.id)} />
                    )}
                    <View style={styles.convoInfo}>
                      <View style={styles.mNameRow}>
                        <Text style={[styles.convoName, i.unread > 0 && styles.convoUnread, { flexShrink: 1 }]} numberOfLines={1}>
                          {i.name}
                        </Text>
                        {i.pinned ? <Ionicons name="pin" size={13} color="#65676B" /> : null}
                        {i.muted ? <Ionicons name="notifications-off" size={13} color="#65676B" /> : null}
                      </View>
                      <Text style={[styles.convoLast, i.unread > 0 && styles.convoUnread]} numberOfLines={1}>
                        {preview}
                      </Text>
                    </View>
                    <View style={styles.mRowRight}>
                      <Text style={styles.mRowTime}>{listTime(i.time)}</Text>
                      {i.unread > 0 && !i.muted ? <View style={styles.unreadDot} /> : <View style={{ height: 12 }} />}
                    </View>
                    <TouchableOpacity
                      style={styles.mMore}
                      onPress={() => { setConfirmClear(false); setConvoMenu(i); }}
                    >
                      <Ionicons name="ellipsis-vertical" size={18} color="#8A8D91" />
                    </TouchableOpacity>
                  </TouchableOpacity>
                );
              })}

              {morePeople.length > 0 ? (
                <>
                  <Text style={styles.mSectionTitle}>More people</Text>
                  {morePeople.map((pp) => (
                    <TouchableOpacity key={pp.id} style={styles.convoRow} onPress={() => openChat(pp)}>
                      <Avatar name={pp.name} size={48} uri={pp.avatar_url} online={isOnline(pp.id)} />
                      <View style={styles.convoInfo}>
                        <Text style={styles.convoName} numberOfLines={1}>{pp.name}</Text>
                        <Text style={styles.convoLast}>{activeText(pp.id) || "Start a chat"}</Text>
                      </View>
                    </TouchableOpacity>
                  ))}
                </>
              ) : null}
              <View style={{ height: 20 }} />
            </ScrollView>
          ) : null}

          {/* ---------------- PEOPLE ---------------- */}
          {mTab === "people" ? (
            <ScrollView>
              {incomingReqs.length > 0 ? (
                <View style={styles.mBlock}>
                  <Text style={styles.mSectionTitle}>Friend requests ({incomingReqs.length})</Text>
                  {incomingReqs.map((r) => {
                    const u = profileMap[r.sender_id] || { id: r.sender_id, name: "ShakilHub User" };
                    return (
                      <View key={r.id} style={styles.personRow}>
                        <Avatar name={u.name} size={52} uri={u.avatar_url} online={isOnline(u.id)} />
                        <View style={styles.personInfo}>
                          <Text style={styles.personName}>{u.name}</Text>
                          <View style={styles.personButtons}>
                            <TouchableOpacity style={styles.primaryBtn} onPress={() => acceptFriend(r)}>
                              <Text style={styles.primaryBtnText}>Confirm</Text>
                            </TouchableOpacity>
                            <TouchableOpacity style={styles.secondaryBtn} onPress={() => removeFriendRow(r)}>
                              <Text style={styles.secondaryBtnText}>Delete</Text>
                            </TouchableOpacity>
                          </View>
                        </View>
                      </View>
                    );
                  })}
                </View>
              ) : null}

              <View style={styles.mBlock}>
                <Text style={styles.mSectionTitle}>
                  Active now ({otherPeople.filter((pp) => isOnline(pp.id)).length})
                </Text>
                {otherPeople.filter((pp) => isOnline(pp.id)).length === 0 ? (
                  <Text style={styles.emptyText}>এখন কেউ অনলাইনে নেই।</Text>
                ) : (
                  otherPeople.filter((pp) => isOnline(pp.id)).map((pp) => (
                    <TouchableOpacity key={pp.id} style={styles.personRow} onPress={() => openChat(pp)}>
                      <Avatar name={pp.name} size={48} uri={pp.avatar_url} online />
                      <View style={styles.personInfo}>
                        <Text style={styles.personName}>{pp.name}</Text>
                        {noteOf(pp.id) ? <Text style={styles.chatStatus} numberOfLines={1}>{noteOf(pp.id)}</Text> : null}
                      </View>
                      <Ionicons name="chatbubble-ellipses" size={22} color={BLUE} />
                    </TouchableOpacity>
                  ))
                )}
              </View>

              <View style={styles.mBlock}>
                <Text style={styles.mSectionTitle}>All people</Text>
                {otherPeople.length === 0 ? (
                  <Text style={styles.emptyText}>এখনো কেউ নেই। বন্ধুদের ShakilHub এ Sign Up করতে বলো।</Text>
                ) : (
                  otherPeople.map((pp) => (
                    <View key={pp.id} style={styles.personRow}>
                      <TouchableOpacity onPress={() => goProfile(pp.id)}>
                        <Avatar name={pp.name} size={48} uri={pp.avatar_url} online={isOnline(pp.id)} />
                      </TouchableOpacity>
                      <View style={styles.personInfo}>
                        <Text style={styles.personName}>{pp.name}</Text>
                        <Text style={styles.chatStatus}>{activeText(pp.id)}</Text>
                      </View>
                      <TouchableOpacity style={styles.mMsgBtn} onPress={() => openChat(pp)}>
                        <Text style={styles.primaryBtnText}>Message</Text>
                      </TouchableOpacity>
                    </View>
                  ))
                )}
              </View>
            </ScrollView>
          ) : null}

          {/* ---------------- NOTIFICATIONS ---------------- */}
          {mTab === "notifs" ? (
            <ScrollView>
              <View style={styles.mBlock}>
                {requestCount > 0 ? (
                  <TouchableOpacity
                    style={styles.notifRow}
                    onPress={() => { setMFilter("requests"); setMTab("chats"); }}
                  >
                    <View style={[styles.notifIcon, { backgroundColor: "#F7B125" }]}>
                      <Ionicons name="mail-unread" size={18} color="#fff" />
                    </View>
                    <View style={styles.notifInfo}>
                      <Text style={styles.notifText}>
                        <Text style={styles.notifName}>{requestCount} message request{requestCount > 1 ? "s" : ""}</Text>
                        {" — অপরিচিতদের মেসেজ"}
                      </Text>
                    </View>
                  </TouchableOpacity>
                ) : null}

                {unreadTotal > 0 ? (
                  <TouchableOpacity style={styles.notifRow} onPress={() => { setMFilter("unread"); setMTab("chats"); }}>
                    <View style={[styles.notifIcon, { backgroundColor: BLUE }]}>
                      <Ionicons name="chatbubble" size={17} color="#fff" />
                    </View>
                    <View style={styles.notifInfo}>
                      <Text style={styles.notifText}>
                        <Text style={styles.notifName}>{unreadTotal} unread message{unreadTotal > 1 ? "s" : ""}</Text>
                      </Text>
                    </View>
                  </TouchableOpacity>
                ) : null}

                {notifications.length === 0 && requestCount === 0 && unreadTotal === 0 ? (
                  <Text style={styles.emptyText}>এখনো কোনো Notification নেই।</Text>
                ) : null}

                {notifications.map((n) => (
                  <View key={n.id} style={styles.notifRow}>
                    <View style={[styles.notifIcon, { backgroundColor: n.type === "like" ? BLUE : "#45BD62" }]}>
                      <Ionicons name={n.type === "like" ? "thumbs-up" : "chatbubble"} size={16} color="#fff" />
                    </View>
                    <View style={styles.notifInfo}>
                      <Text style={styles.notifText}>
                        <Text style={styles.notifName}>{n.name}</Text>
                        {n.type === "like"
                          ? " reacted " + (REACTIONS.find((r) => r.key === n.text)?.emoji || "👍") + " to your post."
                          : " commented: " + n.text}
                      </Text>
                      {n.created_at ? <Text style={styles.notifTime}>{formatDate(n.created_at)}</Text> : null}
                    </View>
                  </View>
                ))}
              </View>
            </ScrollView>
          ) : null}

          {/* ---------------- MENU ---------------- */}
          {mTab === "menu" ? (
            <ScrollView>
              <TouchableOpacity style={styles.mProfile} onPress={() => goProfile(me)}>
                <Avatar name={userName} size={64} uri={avatarOf(me)} online />
                <View style={{ marginLeft: 14, flex: 1 }}>
                  <Text style={styles.personName}>{userName}</Text>
                  <Text style={styles.chatStatus}>View your profile</Text>
                </View>
                <Ionicons name="chevron-forward" size={20} color="#65676B" />
              </TouchableOpacity>

              <View style={styles.menuList}>
                {Platform.OS === "web" ? (
                  <TouchableOpacity style={styles.menuItem} onPress={() => setDark((v) => !v)}>
                    <View style={styles.menuItemIcon}>
                      <Ionicons name={dark ? "sunny" : "moon"} size={20} color="#050505" />
                    </View>
                    <Text style={styles.menuItemText}>Dark mode: {dark ? "On" : "Off"}</Text>
                  </TouchableOpacity>
                ) : null}

                <TouchableOpacity style={styles.menuItem} onPress={() => { setNoteText(myNote); setNoteEdit(true); }}>
                  <View style={styles.menuItemIcon}>
                    <Ionicons name="chatbox-ellipses" size={20} color="#050505" />
                  </View>
                  <Text style={styles.menuItemText}>My note</Text>
                  <Text style={styles.menuCount} numberOfLines={1}>{myNote || "None"}</Text>
                </TouchableOpacity>

                <TouchableOpacity style={styles.menuItem} onPress={() => { setMFilter("requests"); setMTab("chats"); }}>
                  <View style={styles.menuItemIcon}>
                    <Ionicons name="mail-unread" size={20} color="#050505" />
                  </View>
                  <Text style={styles.menuItemText}>Message requests</Text>
                  <Text style={styles.menuCount}>{requestCount}</Text>
                </TouchableOpacity>

                <TouchableOpacity style={styles.menuItem} onPress={() => { setMFilter("archived"); setMTab("chats"); }}>
                  <View style={styles.menuItemIcon}>
                    <Ionicons name="archive" size={20} color="#050505" />
                  </View>
                  <Text style={styles.menuItemText}>Archived chats</Text>
                  <Text style={styles.menuCount}>{chatItems.filter((i) => i.archived).length}</Text>
                </TouchableOpacity>

                <TouchableOpacity style={styles.menuItem} onPress={() => setShowNewGroup(true)}>
                  <View style={styles.menuItemIcon}>
                    <Ionicons name="people" size={20} color="#050505" />
                  </View>
                  <Text style={styles.menuItemText}>Create new group</Text>
                </TouchableOpacity>

                <TouchableOpacity style={styles.menuItem} onPress={() => setShowMessenger(false)}>
                  <View style={styles.menuItemIcon}>
                    <Ionicons name="home" size={20} color="#050505" />
                  </View>
                  <Text style={styles.menuItemText}>Back to ShakilHub</Text>
                </TouchableOpacity>

                <TouchableOpacity style={styles.menuItem} onPress={handleLogout}>
                  <View style={styles.menuItemIcon}>
                    <Ionicons name="log-out" size={20} color="#050505" />
                  </View>
                  <Text style={styles.menuItemText}>Log out</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          ) : null}

          {/* ---------------- BOTTOM TABS ---------------- */}
          <View style={styles.mBottomBar}>
            {tabs.map(([k, on, off, label, n]) => (
              <TouchableOpacity
                key={k}
                style={styles.mTabItem}
                onPress={() => { setMTab(k); if (k === "notifs") fetchNotifications(); }}
              >
                <View>
                  <Ionicons name={mTab === k ? on : off} size={26} color={mTab === k ? BLUE : "#65676B"} />
                  {n > 0 ? (
                    <View style={styles.mTabBadge}>
                      <Text style={styles.badgeText}>{n > 9 ? "9+" : n}</Text>
                    </View>
                  ) : null}
                </View>
                <Text style={[styles.mTabLabel, mTab === k && { color: BLUE }]}>{label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* CHAT OPTIONS (long press / ⋮) */}
        {convoMenu ? (
          <View style={styles.mmOverlay}>
            <Pressable style={styles.mmBackdrop} onPress={() => setConvoMenu(null)} />
            <View style={styles.mmCard}>
              <Text style={styles.fwdTitle} numberOfLines={1}>{convoMenu.name}</Text>
              {convoMenu.kind === "chat" ? (
                <>
                  <TouchableOpacity style={styles.mmRow} onPress={() => { togglePin(convoMenu.id); setConvoMenu(null); }}>
                    <Ionicons name={convoMenu.pinned ? "pin-outline" : "pin"} size={22} color="#050505" />
                    <Text style={styles.mmRowText}>{convoMenu.pinned ? "Unpin" : "Pin chat"}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.mmRow} onPress={() => { savePref(convoMenu.id, { muted: !convoMenu.muted }); setConvoMenu(null); }}>
                    <Ionicons name={convoMenu.muted ? "notifications" : "notifications-off"} size={22} color="#050505" />
                    <Text style={styles.mmRowText}>{convoMenu.muted ? "Unmute" : "Mute"}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.mmRow} onPress={() => { toggleArchive(convoMenu.id); setConvoMenu(null); }}>
                    <Ionicons name={convoMenu.archived ? "arrow-undo" : "archive"} size={22} color="#050505" />
                    <Text style={styles.mmRowText}>{convoMenu.archived ? "Unarchive" : "Archive"}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.mmRow} onPress={() => { const u = convoMenu.id; setConvoMenu(null); goProfile(u); }}>
                    <Ionicons name="person-circle-outline" size={22} color="#050505" />
                    <Text style={styles.mmRowText}>View profile</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.mmRow}
                    onPress={() => {
                      if (!confirmClear) { setConfirmClear(true); return; }
                      savePref(convoMenu.id, { cleared_at: new Date().toISOString() });
                      setConvoMenu(null);
                      showMessage("Chat মুছে ফেলা হয়েছে (শুধু তোমার কাছ থেকে)", "success");
                    }}
                  >
                    <Ionicons name="trash-outline" size={22} color="#E41E3F" />
                    <Text style={[styles.mmRowText, { color: "#E41E3F" }]}>
                      {confirmClear ? "নিশ্চিত? আবার চাপো" : "Delete chat"}
                    </Text>
                  </TouchableOpacity>
                </>
              ) : (
                <>
                  <TouchableOpacity style={styles.mmRow} onPress={() => { const g = convoMenu.id; setConvoMenu(null); setGroupChat(g); }}>
                    <Ionicons name="chatbubbles-outline" size={22} color="#050505" />
                    <Text style={styles.mmRowText}>Open group</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.mmRow} onPress={() => { const g = convoMenu.id; setConvoMenu(null); leaveGroupById(g); }}>
                    <Ionicons name="exit-outline" size={22} color="#E41E3F" />
                    <Text style={[styles.mmRowText, { color: "#E41E3F" }]}>Leave group</Text>
                  </TouchableOpacity>
                </>
              )}
            </View>
          </View>
        ) : null}

        {/* NEW MESSAGE */}
        {showCompose ? (
          <View style={styles.mmOverlay}>
            <Pressable style={styles.mmBackdrop} onPress={() => setShowCompose(false)} />
            <View style={[styles.mmCard, { maxHeight: "78%", padding: 14 }]}>
              <Text style={styles.sectionTitle}>New message</Text>
              <TextInput
                style={styles.settingsInput}
                placeholder="To: নাম লিখে খোঁজো"
                placeholderTextColor="#8A8D91"
                value={composeSearch}
                onChangeText={setComposeSearch}
                autoFocus
              />
              <TouchableOpacity
                style={styles.personRow}
                onPress={() => { setShowCompose(false); setShowNewGroup(true); }}
              >
                <View style={styles.grpIcon}>
                  <Ionicons name="people" size={22} color="#fff" />
                </View>
                <Text style={[styles.personName, { flex: 1, marginLeft: 12 }]}>Create new group</Text>
              </TouchableOpacity>
              <ScrollView style={{ maxHeight: 340 }} keyboardShouldPersistTaps="handled">
                {composeList.length === 0 ? (
                  <Text style={styles.emptyText}>কাউকে পাওয়া যায়নি।</Text>
                ) : (
                  composeList.map((pp) => (
                    <TouchableOpacity
                      key={pp.id}
                      style={styles.personRow}
                      onPress={() => { setShowCompose(false); openChat(pp); }}
                    >
                      <Avatar name={pp.name} size={42} uri={pp.avatar_url} online={isOnline(pp.id)} />
                      <View style={styles.personInfo}>
                        <Text style={styles.personName}>{pp.name}</Text>
                        {activeText(pp.id) ? <Text style={styles.chatStatus}>{activeText(pp.id)}</Text> : null}
                      </View>
                    </TouchableOpacity>
                  ))
                )}
              </ScrollView>
            </View>
          </View>
        ) : null}

        {/* NOTE */}
        {noteEdit ? (
          <View style={styles.mmOverlay}>
            <Pressable style={styles.mmBackdrop} onPress={() => setNoteEdit(false)} />
            <View style={[styles.mmCard, { padding: 16 }]}>
              <Text style={styles.sectionTitle}>Your note</Text>
              <Text style={styles.chatStatus}>বন্ধুরা ২৪ ঘণ্টা পর্যন্ত তোমার ছবির উপরে এটা দেখবে।</Text>
              <TextInput
                style={[styles.settingsInput, { marginTop: 10 }]}
                placeholder="কী ভাবছো?"
                placeholderTextColor="#8A8D91"
                value={noteText}
                onChangeText={setNoteText}
                maxLength={60}
                autoFocus
              />
              <Text style={[styles.chatStatus, { textAlign: "right", marginBottom: 8 }]}>{noteText.length}/60</Text>
              <View style={{ flexDirection: "row", gap: 8 }}>
                {myNote ? (
                  <TouchableOpacity style={styles.secondaryBtn} onPress={() => saveNote("")}>
                    <Text style={styles.secondaryBtnText}>Delete note</Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity style={styles.secondaryBtn} onPress={() => setNoteEdit(false)}>
                    <Text style={styles.secondaryBtnText}>Cancel</Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity style={styles.primaryBtn} onPress={() => saveNote(noteText)}>
                  <Text style={styles.primaryBtnText}>Share</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        ) : null}

        {showNewGroup ? (
          <View style={styles.mmOverlay}>
            <Pressable style={styles.mmBackdrop} onPress={() => setShowNewGroup(false)} />
            <View style={[styles.mmCard, { maxHeight: "80%", padding: 14 }]}>
              <Text style={styles.sectionTitle}>New group</Text>
              <TextInput
                style={styles.settingsInput}
                placeholder="গ্রুপের নাম"
                placeholderTextColor="#8A8D91"
                value={ngName}
                onChangeText={setNgName}
              />
              <Text style={styles.detailLabel}>সদস্য বেছে নাও</Text>
              <ScrollView style={{ maxHeight: 300, marginBottom: 10 }}>
                {otherPeople.map((pp) => (
                  <TouchableOpacity
                    key={pp.id}
                    style={styles.personRow}
                    onPress={() => setNgSel((prev) => ({ ...prev, [pp.id]: !prev[pp.id] }))}
                  >
                    <Avatar name={pp.name} size={40} uri={pp.avatar_url} />
                    <Text style={[styles.personName, { flex: 1, marginLeft: 12 }]}>{pp.name}</Text>
                    <Ionicons name={ngSel[pp.id] ? "checkbox" : "square-outline"} size={24} color={BLUE} />
                  </TouchableOpacity>
                ))}
              </ScrollView>
              <TouchableOpacity style={styles.primaryBtnWide} onPress={createGroup} disabled={loading}>
                {loading ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.primaryBtnText}>Create group</Text>}
              </TouchableOpacity>
            </View>
          </View>
        ) : null}
      </View>
    );
  }

  // ---------- REELS ----------
  const renderReels = () => (
    <View style={styles.reelsWrap} onLayout={(e) => setReelH(e.nativeEvent.layout.height)}>
      {reelH > 0 ? (
        videoPosts.length === 0 ? (
          <View style={styles.reelEmpty}>
            <Ionicons name="videocam-outline" size={48} color="#fff" />
            <Text style={styles.reelEmptyText}>এখনো কোনো Reel নেই। Home থেকে ভিডিও পোস্ট করো!</Text>
          </View>
        ) : (
          <ScrollView
            pagingEnabled
            snapToInterval={reelH}
            decelerationRate="fast"
            showsVerticalScrollIndicator={false}
            scrollEventThrottle={50}
            onScroll={(e) => setReelIdx(Math.round(e.nativeEvent.contentOffset.y / reelH))}
          >
            {videoPosts.map((p, i) => {
              needStats(p.id);
              const name = profileMap[p.user_id]?.name || p.user_name || "ShakilHub User";
              const my = REACTIONS.find((r) => r.key === likes[p.id]);
              return (
                <View key={p.id} style={{ height: reelH, width: "100%", backgroundColor: "#000" }}>
                  <ReelVideo uri={p.video_url} active={i === reelIdx} />

                  <View style={styles.reelBottom} pointerEvents="box-none">
                    <TouchableOpacity style={styles.reelUser} onPress={() => openProfile(p.user_id)}>
                      <Avatar name={name} size={36} uri={avatarOf(p.user_id)} />
                      <Text style={styles.reelName}>{name}</Text>
                    </TouchableOpacity>
                    {p.user_id !== me ? (
                      <TouchableOpacity
                        style={[styles.reelFollow, iFollow(p.user_id) && { backgroundColor: "rgba(255,255,255,0.25)" }]}
                        onPress={() => toggleFollow(p.user_id)}
                      >
                        <Text style={styles.reelFollowText}>{iFollow(p.user_id) ? "Following" : "Follow"}</Text>
                      </TouchableOpacity>
                    ) : null}
                    {p.content ? <Text style={styles.reelCaption} numberOfLines={3}>{p.content}</Text> : null}
                  </View>

                  <View style={styles.reelSide} pointerEvents="box-none">
                    <TouchableOpacity style={styles.reelBtn} onPress={() => toggleLike(p.id)}>
                      <Text style={{ fontSize: 30 }}>{my ? my.emoji : "🤍"}</Text>
                      <Text style={styles.reelBtnText}>{likeCounts[p.id] || 0}</Text>
                    </TouchableOpacity>
                    <View style={styles.reelBtn}>
                      <Ionicons name="chatbubble" size={28} color="#fff" />
                      <Text style={styles.reelBtnText}>{commentCounts[p.id] || 0}</Text>
                    </View>
                    <TouchableOpacity style={styles.reelBtn} onPress={() => { setShareCaption(""); setShareTarget(p); }}>
                      <Ionicons name="arrow-redo" size={28} color="#fff" />
                      <Text style={styles.reelBtnText}>Share</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })}
          </ScrollView>
        )
      ) : null}
    </View>
  );

  // ---------- MAIN APP ----------
  const videoPosts = visiblePosts.filter((p) => !!p.video_url);
  // friends-first feed: posts from me, friends and people I follow get a 36 hour head start
  const closeIds = new Set([
    ...friendReqs
      .filter((x) => x.status === "accepted" && (x.sender_id === me || x.receiver_id === me))
      .map((x) => (x.sender_id === me ? x.receiver_id : x.sender_id)),
    ...follows.filter((f) => f.follower_id === me).map((f) => f.following_id),
    me,
  ]);
  const rankScore = (p) => new Date(p.created_at).getTime() + (closeIds.has(p.user_id) ? 36 * 3600 * 1000 : 0);
  const feedPosts = [...visiblePosts].sort((a, b) => rankScore(b) - rankScore(a)).slice(0, feedCount);
  const today = new Date();
  const memories = visiblePosts.filter((p) => {
    if (p.user_id !== me) return false;
    const d = new Date(p.created_at);
    return d.getMonth() === today.getMonth() && d.getDate() === today.getDate() && d.getFullYear() < today.getFullYear();
  });
  const suggestions = otherPeople
    .filter((pp) => friendStatus(pp.id).state === "none")
    .sort((a, b) => mutualCount(b.id) - mutualCount(a.id))
    .slice(0, 10);
  const todayMD = String(today.getMonth() + 1).padStart(2, "0") + "-" + String(today.getDate()).padStart(2, "0");
  const birthdays = otherPeople.filter((pp) => pp.birth_date && String(pp.birth_date).slice(5, 10) === todayMD);
  const trending = (() => {
    const since = Date.now() - 7 * 86400000;
    const m = {};
    visiblePosts.forEach((x) => {
      if (new Date(x.created_at).getTime() < since) return;
      (x.content || "").match(/#[^\s#@]+/g)?.forEach((t) => { const k = t.toLowerCase(); m[k] = (m[k] || 0) + 1; });
    });
    return Object.entries(m).sort((a, b) => b[1] - a[1]).slice(0, 6);
  })();
  const notifUnread = notifications.filter((n) => n.created_at && new Date(n.created_at).getTime() > notifSeen).length;

  const leftSidebar = (
    <ScrollView style={styles.sideCol} showsVerticalScrollIndicator={false}>
      <TouchableOpacity style={styles.sideItem} onPress={() => openProfile(me)}>
        <Avatar name={userName} size={36} uri={avatarOf(me)} />
        <Text style={styles.sideText} numberOfLines={1}>{userName}</Text>
      </TouchableOpacity>
      {[
        ["people", "Friends", () => setActiveTab("friends"), BLUE],
        ["play-circle", "Reels", () => setActiveTab("video"), "#F3425F"],
        ["notifications", "Notifications", () => setActiveTab("notifications"), "#F7B125"],
        ["bookmark", "Saved", () => { setViewUserId(null); setMenuView("saved"); setActiveTab("menu"); }, "#8E44AD"],
        ["chatbubble-ellipses", "Messenger", () => { setChatUser(null); setGroupChat(null); setShowMessenger(true); }, "#00A5A5"],
        ["moon", dark ? "Light mode" : "Dark mode", () => setDark((v) => !v), "#65676B"],
      ].map(([icon, label, onPress, color]) => (
        <TouchableOpacity key={label} style={styles.sideItem} onPress={onPress}>
          <Ionicons name={icon} size={30} color={color} />
          <Text style={styles.sideText}>{label}</Text>
        </TouchableOpacity>
      ))}
    </ScrollView>
  );

  const rightSidebar = (
    <ScrollView style={styles.sideCol} showsVerticalScrollIndicator={false}>
      {incomingReqs.length > 0 ? (
        <TouchableOpacity style={styles.sideItem} onPress={() => setActiveTab("friends")}>
          <Ionicons name="person-add" size={26} color={BLUE} />
          <Text style={styles.sideText}>{incomingReqs.length} friend request{incomingReqs.length > 1 ? "s" : ""}</Text>
        </TouchableOpacity>
      ) : null}
      <Text style={styles.sideTitle}>Contacts</Text>
      {otherPeople.length === 0 ? (
        <Text style={[styles.emptyText, { textAlign: "left", paddingHorizontal: 8 }]}>এখনো কেউ নেই।</Text>
      ) : (
        [...otherPeople].sort((x, y) => (isOnline(y.id) ? 1 : 0) - (isOnline(x.id) ? 1 : 0)).map((pp) => (
          <TouchableOpacity key={pp.id} style={styles.sideItem} onPress={() => openChat(pp)}>
            <Avatar name={pp.name} size={36} uri={pp.avatar_url} online={isOnline(pp.id)} />
            <Text style={styles.sideText} numberOfLines={1}>{pp.name}</Text>
          </TouchableOpacity>
        ))
      )}
    </ScrollView>
  );

  return (
    <View style={styles.app}>
      <StatusBar barStyle="dark-content" />

      {/* HEADER */}
      <View style={styles.header}>
        <Image source={LOGO} style={styles.headerLogoImg} resizeMode="contain" />

        <View style={styles.headerActions}>
          <TouchableOpacity style={styles.headerIcon} onPress={() => setShowCreateMenu((v) => !v)}>
            <Ionicons name="add" size={24} color="#050505" />
          </TouchableOpacity>

          <TouchableOpacity style={styles.headerIcon} onPress={() => openSearch("")}>
            <Ionicons name="search" size={20} color="#050505" />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.headerIcon}
            onPress={() => { setChatUser(null); setGroupChat(null); setShowMessenger(true); }}
          >
            <Ionicons name="chatbubble-ellipses" size={20} color="#050505" />
            {unreadTotal > 0 ? (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{unreadTotal > 9 ? "9+" : unreadTotal}</Text>
              </View>
            ) : null}
          </TouchableOpacity>
        </View>
      </View>

      {showCreateMenu ? (
        <>
          <Pressable style={styles.cmBackdrop} onPress={() => setShowCreateMenu(false)} />
          <View style={styles.cmCard}>
            {[
              ["create-outline", "Post", () => setShowPostModal(true)],
              ["add-circle-outline", "Story", () => setCreating(true)],
              ["film-outline", "Reel", () => { setShowPostModal(true); pickVideo(); }],
              ["radio-outline", "Live", () => showMessage("Live video শীঘ্রই আসছে!")],
              ["chatbox-ellipses-outline", "Note", () => { setChatUser(null); setGroupChat(null); setNoteText(noteOf(me)); setNoteEdit(true); setShowMessenger(true); }],
            ].map(([icon, label, fn]) => (
              <TouchableOpacity key={label} style={styles.cmItem} onPress={() => { setShowCreateMenu(false); fn(); }}>
                <Ionicons name={icon} size={22} color="#050505" />
                <Text style={styles.cmText}>{label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </>
      ) : null}

      {/* TOP TAB BAR */}
      <View style={styles.tabBar}>
        {TABS.map((tab) => {
          const active = activeTab === tab.key;
          return (
            <TouchableOpacity
              key={tab.key}
              style={[styles.tabItem, active && styles.tabItemActive]}
              onPress={() => {
                setActiveTab(tab.key);
                if (tab.key === "menu") { setViewUserId(null); setMenuView(null); }
              }}
            >
              <Ionicons name={active ? tab.icon : tab.off} size={26} color={active ? BLUE : "#65676B"} />
              {tab.key === "friends" && incomingReqs.length > 0 ? (
                <View style={styles.tabBadge}>
                  <Text style={styles.badgeText}>{incomingReqs.length > 9 ? "9+" : incomingReqs.length}</Text>
                </View>
              ) : null}
              {tab.key === "notifications" && notifUnread > 0 && !active ? (
                <View style={styles.tabBadge}>
                  <Text style={styles.badgeText}>{notifUnread > 9 ? "9+" : notifUnread}</Text>
                </View>
              ) : null}
            </TouchableOpacity>
          );
        })}
      </View>

      <View style={styles.mainRow}>
      {wide ? leftSidebar : null}
      <View style={{ flex: 1 }}>
      {activeTab === "video" ? renderReels() : (
      <ScrollView
        style={styles.feedScroll}
        contentContainerStyle={styles.feedContent}
        scrollEventThrottle={250}
        onScroll={(e) => {
          const n = e.nativeEvent;
          if (activeTab === "home" && n.contentOffset.y + n.layoutMeasurement.height > n.contentSize.height - 700) {
            setFeedCount((c) => (c < visiblePosts.length ? c + 10 : c));
          }
        }}
        refreshControl={
          activeTab === "home" ? (
            <RefreshControl refreshing={postsLoading} onRefresh={() => { setFeedCount(10); fetchPosts(); fetchStories(); }} />
          ) : undefined
        }
      >
        {noticeBar}

        {/* HOME */}
        {activeTab === "home" ? (
          <>
            <View style={styles.composer}>
              <View style={styles.composerTop}>
                <TouchableOpacity onPress={() => openProfile(me)}>
                  <Avatar name={userName} uri={avatarOf(me)} />
                </TouchableOpacity>
                <TouchableOpacity style={styles.composerPill} onPress={() => setShowPostModal(true)}>
                  <Text style={styles.composerPillText} numberOfLines={1}>{`What's on your mind, ${userName}?`}</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.composerDivider} />

              <View style={styles.composerActions}>
                <TouchableOpacity style={styles.composerAction} onPress={() => { setShowPostModal(true); pickImage(); }}>
                  <Ionicons name="images" size={22} color="#45BD62" />
                  <Text style={styles.composerActionText}>Photo</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.composerAction} onPress={() => { setShowPostModal(true); pickVideo(); }}>
                  <Ionicons name="videocam" size={22} color="#F3425F" />
                  <Text style={styles.composerActionText}>Video</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.composerAction} onPress={() => { setShowPostModal(true); setShowFeelings(true); }}>
                  <Ionicons name="happy" size={22} color="#F7B125" />
                  <Text style={styles.composerActionText}>Feeling</Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* STORIES */}
            <View style={styles.storySection}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <TouchableOpacity style={styles.sCard} onPress={() => setCreating(true)}>
                  <View style={styles.sCreateTop}>
                    {avatarOf(me) ? (
                      <Image source={{ uri: avatarOf(me) }} style={styles.sFill} resizeMode="cover" />
                    ) : (
                      <View style={[styles.sFill, { backgroundColor: "#B8C2D8" }]} />
                    )}
                  </View>
                  <View style={styles.sCreateBottom}>
                    <Text style={styles.sCreateText}>Create story</Text>
                  </View>
                  <View style={styles.sPlus}>
                    <Ionicons name="add" size={26} color="#fff" />
                  </View>
                </TouchableOpacity>

                {storyGroups.map((g) => {
                  const u = g.uid === me
                    ? { name: userName, avatar_url: avatarOf(me) }
                    : profileMap[g.uid] || { name: g.last.user_name };
                  const seen = g.list.every((st) => viewed[st.id]);
                  const st = g.last;
                  return (
                    <TouchableOpacity key={g.uid} style={styles.sCard} onPress={() => openStory(g.uid)}>
                      {st.image_url ? (
                        <Image source={{ uri: st.image_url }} style={styles.sFill} resizeMode="cover" />
                      ) : st.video_url ? (
                        <View style={[styles.sFill, { backgroundColor: "#111", alignItems: "center", justifyContent: "center" }]}>
                          <Ionicons name="play-circle" size={38} color="#fff" />
                        </View>
                      ) : (
                        <View style={[styles.sFill, { backgroundColor: st.bg_color || BLUE, padding: 8, justifyContent: "center" }]}>
                          <Text style={styles.sCardText} numberOfLines={5}>{st.text_content}</Text>
                        </View>
                      )}
                      <View style={[styles.sRing, { borderColor: seen ? "#B0B3B8" : BLUE }]}>
                        <Avatar name={u.name} size={32} uri={u.avatar_url} />
                      </View>
                      <Text style={styles.sName} numberOfLines={1}>
                        {g.uid === me ? "Your story" : u.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            </View>

            {postsLoading ? (
              <View style={styles.center}>
                <ActivityIndicator size="large" color={BLUE} />
                <Text style={styles.loadingText}>Loading Posts...</Text>
              </View>
            ) : visiblePosts.length === 0 ? (
              <View style={styles.emptyFeed}>
                <Text style={styles.emptyEmoji}>🌎</Text>
                <Text style={styles.emptyTitle}>Welcome to ShakilHub!</Text>
                <Text style={styles.emptyText}>এখনো কোনো Post নেই। প্রথম Post টি তুমি করো!</Text>
              </View>
            ) : (
              <>
                {birthdays.length > 0 ? (
                  <View style={styles.bdayCard}>
                    <Text style={styles.bdayEmoji}>🎂</Text>
                    <View style={{ flex: 1, marginLeft: 10 }}>
                      <Text style={styles.memTitle} numberOfLines={2}>
                        {birthdays.map((b) => b.name).join(", ")} {birthdays.length > 1 ? "have birthdays" : "has a birthday"} today
                      </Text>
                      <TouchableOpacity
                        style={styles.bdayBtn}
                        onPress={() => { const b = birthdays[0]; openChat(b); setChatInput("Happy birthday! 🎂🎉"); }}
                      >
                        <Text style={styles.primaryBtnText}>Wish {birthdays[0].name.split(" ")[0]}</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ) : null}

                {trending.length > 0 ? (
                  <View style={styles.trendCard}>
                    <Text style={styles.memTitle}>🔥 Trending</Text>
                    <View style={styles.trendRow}>
                      {trending.map(([tag, n]) => (
                        <TouchableOpacity key={tag} style={styles.trendChip} onPress={() => openSearch(tag)}>
                          <Text style={styles.trendChipText}>{tag}</Text>
                          <Text style={styles.trendCount}>{n}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </View>
                ) : null}

                {memories.length > 0 ? (
                  <>
                    <View style={styles.memCard}>
                      <Ionicons name="time" size={22} color={BLUE} />
                      <View style={{ marginLeft: 10, flex: 1 }}>
                        <Text style={styles.memTitle}>On this day</Text>
                        <Text style={styles.memSub}>আগের বছরগুলোতে আজকের দিনে তোমার {memories.length}টি পোস্ট</Text>
                      </View>
                    </View>
                    {memories.map(renderPost)}
                  </>
                ) : null}

                {feedPosts.map((p, i) => (
                  <React.Fragment key={p.id}>
                    {renderPost(p)}
                    {i === 2 && suggestions.length > 0 ? (
                      <View style={styles.sugWrap}>
                        <Text style={styles.sectionTitle}>People you may know</Text>
                        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                          {suggestions.map((pp) => (
                            <View key={pp.id} style={styles.sugCard}>
                              <TouchableOpacity onPress={() => openProfile(pp.id)} style={{ alignItems: "center" }}>
                                <Avatar name={pp.name} size={84} uri={pp.avatar_url} />
                                <Text style={styles.sugName} numberOfLines={1}>{pp.name}</Text>
                                {mutualCount(pp.id) > 0 ? <Text style={styles.sugMutual}>{mutualCount(pp.id)} mutual friend{mutualCount(pp.id) > 1 ? "s" : ""}</Text> : null}
                              </TouchableOpacity>
                              <TouchableOpacity style={styles.primaryBtnWide} onPress={() => sendFriendReq(pp.id)}>
                                <Text style={styles.primaryBtnText}>Add friend</Text>
                              </TouchableOpacity>
                            </View>
                          ))}
                        </ScrollView>
                      </View>
                    ) : null}
                  </React.Fragment>
                ))}

                {visiblePosts.length > feedCount ? <ActivityIndicator style={{ padding: 16 }} color={BLUE} /> : null}
              </>
            )}
          </>
        ) : null}

        {/* FRIENDS */}
        {activeTab === "friends" ? (
          <>
            {incomingReqs.length > 0 ? (
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>Friend requests ({incomingReqs.length})</Text>
                {incomingReqs.map((r) => {
                  const u = profileMap[r.sender_id] || { id: r.sender_id, name: "ShakilHub User" };
                  return (
                    <View key={r.id} style={styles.personRow}>
                      <TouchableOpacity onPress={() => openProfile(u.id)}>
                        <Avatar name={u.name} size={60} uri={u.avatar_url} online={isOnline(u.id)} />
                      </TouchableOpacity>
                      <View style={styles.personInfo}>
                        <TouchableOpacity onPress={() => openProfile(u.id)}>
                          <Text style={styles.personName}>{u.name}</Text>
                        </TouchableOpacity>
                        <View style={styles.personButtons}>
                          <TouchableOpacity style={styles.primaryBtn} onPress={() => acceptFriend(r)}>
                            <Text style={styles.primaryBtnText}>Confirm</Text>
                          </TouchableOpacity>
                          <TouchableOpacity style={styles.secondaryBtn} onPress={() => removeFriendRow(r)}>
                            <Text style={styles.secondaryBtnText}>Delete</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    </View>
                  );
                })}
              </View>
            ) : null}

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>People you may know</Text>

              {otherPeople.length === 0 ? (
                <Text style={styles.emptyText}>এখনো কেউ নেই। বন্ধুদের ShakilHub এ Sign Up করতে বলো।</Text>
              ) : (
                otherPeople.map((p) => (
                  <View key={p.id} style={styles.personRow}>
                    <TouchableOpacity onPress={() => openProfile(p.id)}>
                      <Avatar name={p.name} size={60} uri={p.avatar_url} online={isOnline(p.id)} />
                    </TouchableOpacity>
                    <View style={styles.personInfo}>
                      <TouchableOpacity onPress={() => openProfile(p.id)}>
                        <Text style={styles.personName}>{p.name}</Text>
                      </TouchableOpacity>
                      <View style={styles.personButtons}>
                        {renderFriendBtn(p.id)}
                        <TouchableOpacity
                          style={iFollow(p.id) ? styles.secondaryBtn : styles.primaryBtn}
                          onPress={() => toggleFollow(p.id)}
                        >
                          <Text style={iFollow(p.id) ? styles.secondaryBtnText : styles.primaryBtnText}>
                            {iFollow(p.id) ? "Following" : "Follow"}
                          </Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.secondaryBtn} onPress={() => openChat(p)}>
                          <Text style={styles.secondaryBtnText}>Message</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  </View>
                ))
              )}
            </View>
          </>
        ) : null}

        {/* VIDEO */}
        {activeTab === "video" ? (
          <>
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Videos</Text>
            </View>
            {videoPosts.length === 0 ? (
              <View style={styles.emptyFeed}>
                <Ionicons name="videocam-outline" size={48} color={BLUE} />
                <Text style={styles.emptyTitle}>No videos yet</Text>
                <Text style={styles.emptyText}>Home থেকে প্রথম ভিডিও টি তুমি পোস্ট করো!</Text>
              </View>
            ) : (
              videoPosts.map(renderPost)
            )}
          </>
        ) : null}

        {/* NOTIFICATIONS */}
        {activeTab === "notifications" ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Notifications</Text>

            {notifications.length === 0 ? (
              <Text style={styles.emptyText}>
                এখনো কোনো Notification নেই। কেউ তোমার পোস্টে Like বা Comment করলে এখানে দেখা যাবে।
              </Text>
            ) : (
              notifications.map((n) => (
                <View
                  key={n.id}
                  style={[styles.notifRow, n.created_at && new Date(n.created_at).getTime() > notifSeen && styles.notifRowNew]}
                >
                  <View style={[styles.notifIcon, { backgroundColor: n.type === "like" ? BLUE : "#45BD62" }]}>
                    <Ionicons name={n.type === "like" ? "thumbs-up" : "chatbubble"} size={16} color="#fff" />
                  </View>
                  <View style={styles.notifInfo}>
                    <Text style={styles.notifText}>
                      <Text style={styles.notifName}>{n.name}</Text>
                      {n.type === "like"
                        ? " reacted " + (REACTIONS.find((r) => r.key === n.text)?.emoji || "👍") + " to your post."
                        : " commented: " + n.text}
                    </Text>
                    {n.created_at ? <Text style={styles.notifTime}>{formatDate(n.created_at)}</Text> : null}
                  </View>
                </View>
              ))
            )}
          </View>
        ) : null}

        {/* MENU / PROFILE */}
        {activeTab === "menu" ? (
          <>
            {menuView ? renderMenuView() : renderProfile()}

            {!viewUserId && !menuView ? (
              <>
                <View style={styles.menuList}>
                  {[
                    ["people", "Friends", otherPeople.filter((pp) => isOnline(pp.id)).length + " online", BLUE, () => setActiveTab("friends")],
                    ["stats-chart", "Creator dashboard", "", "#8E44AD", () => setMenuView("dashboard")],
                    ["time", "Memories", "", "#00A5A5", () => setMenuView("memories")],
                    ["bookmark", "Saved", String(saved.length), "#8E44AD", () => setMenuView("saved")],
                    ["play-circle", "Reels", "", "#F3425F", () => setActiveTab("video")],
                  ].map(([icon, label, hint, color, fn]) => (
                    <TouchableOpacity key={label} style={styles.menuItem} onPress={fn}>
                      <View style={styles.menuItemIcon}>
                        <Ionicons name={icon} size={20} color={color} />
                      </View>
                      <Text style={styles.menuItemText}>{label}</Text>
                      {hint ? <Text style={styles.menuCount}>{hint}</Text> : null}
                      <Ionicons name="chevron-forward" size={18} color="#65676B" />
                    </TouchableOpacity>
                  ))}
                </View>

                <View style={styles.settingsCard}>
                  <Text style={styles.settingsHeading}>Change name</Text>
                  <TextInput
                    style={styles.settingsInput}
                    placeholder="New name"
                    placeholderTextColor="#65676B"
                    value={newName}
                    onChangeText={setNewName}
                    autoCapitalize="words"
                  />
                  <TouchableOpacity style={styles.primaryBtnWide} onPress={saveName} disabled={settingsLoading}>
                    {settingsLoading ? (
                      <ActivityIndicator color="#fff" size="small" />
                    ) : (
                      <Text style={styles.primaryBtnText}>Save name</Text>
                    )}
                  </TouchableOpacity>
                </View>

                <View style={styles.settingsCard}>
                  <Text style={styles.settingsHeading}>Change password</Text>
                  <TextInput
                    style={styles.settingsInput}
                    placeholder="New password"
                    placeholderTextColor="#65676B"
                    value={newPassword}
                    onChangeText={setNewPassword}
                    secureTextEntry
                  />
                  <TextInput
                    style={styles.settingsInput}
                    placeholder="Confirm new password"
                    placeholderTextColor="#65676B"
                    value={confirmPassword}
                    onChangeText={setConfirmPassword}
                    secureTextEntry
                  />
                  <TouchableOpacity style={styles.primaryBtnWide} onPress={changePassword} disabled={settingsLoading}>
                    {settingsLoading ? (
                      <ActivityIndicator color="#fff" size="small" />
                    ) : (
                      <Text style={styles.primaryBtnText}>Change password</Text>
                    )}
                  </TouchableOpacity>
                </View>

                {showDelete ? (
                  <View style={styles.settingsCard}>
                    <Text style={[styles.settingsHeading, { color: "#E41E3F" }]}>Delete account</Text>
                    <Text style={{ color: "#65676B", fontSize: 13, lineHeight: 19, marginBottom: 10 }}>
                      এতে তোমার প্রোফাইল, পোস্ট, কমেন্ট, লাইক আর মেসেজ চিরতরে মুছে যাবে। এটা ফেরানো যাবে না।
                      নিশ্চিত করতে নিচে DELETE লেখো।
                    </Text>
                    <TextInput
                      style={styles.settingsInput}
                      placeholder="DELETE"
                      placeholderTextColor="#8A8D91"
                      value={delText}
                      onChangeText={setDelText}
                      autoCapitalize="characters"
                    />
                    <View style={{ flexDirection: "row", gap: 8 }}>
                      <TouchableOpacity style={styles.secondaryBtn} onPress={() => { setShowDelete(false); setDelText(""); }}>
                        <Text style={styles.secondaryBtnText}>Cancel</Text>
                      </TouchableOpacity>
                      <TouchableOpacity style={[styles.primaryBtn, { backgroundColor: "#E41E3F" }]} onPress={deleteAccount} disabled={loading}>
                        {loading ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.primaryBtnText}>Delete forever</Text>}
                      </TouchableOpacity>
                    </View>
                  </View>
                ) : null}

                <View style={styles.menuList}>
                  <TouchableOpacity style={styles.menuItem} onPress={() => setMenuView("saved")}>
                    <View style={styles.menuItemIcon}>
                      <Ionicons name="bookmark" size={20} color="#050505" />
                    </View>
                    <Text style={styles.menuItemText}>Saved posts</Text>
                    <Text style={styles.menuCount}>{saved.length}</Text>
                  </TouchableOpacity>

                  <TouchableOpacity style={styles.menuItem} onPress={() => setMenuView("blocked")}>
                    <View style={styles.menuItemIcon}>
                      <Ionicons name="ban" size={20} color="#050505" />
                    </View>
                    <Text style={styles.menuItemText}>Blocked users</Text>
                    <Text style={styles.menuCount}>{blocks.length}</Text>
                  </TouchableOpacity>

                  {Platform.OS === "web" ? (
                    <TouchableOpacity style={styles.menuItem} onPress={() => setDark((v) => !v)}>
                      <View style={styles.menuItemIcon}>
                        <Ionicons name={dark ? "sunny" : "moon"} size={20} color="#050505" />
                      </View>
                      <Text style={styles.menuItemText}>Dark mode: {dark ? "On" : "Off"}</Text>
                    </TouchableOpacity>
                  ) : null}

                  <TouchableOpacity style={styles.menuItem} onPress={() => { setShowDelete((v) => !v); setDelText(""); }}>
                    <View style={styles.menuItemIcon}>
                      <Ionicons name="person-remove" size={20} color="#E41E3F" />
                    </View>
                    <Text style={[styles.menuItemText, { color: "#E41E3F" }]}>Delete account</Text>
                  </TouchableOpacity>

                  <TouchableOpacity style={styles.menuItem} onPress={() => showMessage("Help & support শীঘ্রই আসছে!")}>
                    <View style={styles.menuItemIcon}>
                      <Ionicons name="help-circle" size={22} color="#050505" />
                    </View>
                    <Text style={styles.menuItemText}>Help & support</Text>
                    <Ionicons name="chevron-forward" size={20} color="#65676B" />
                  </TouchableOpacity>

                  <TouchableOpacity style={styles.menuItem} onPress={handleLogout} disabled={loading}>
                    <View style={styles.menuItemIcon}>
                      <Ionicons name="log-out" size={20} color="#050505" />
                    </View>
                    <Text style={styles.menuItemText}>Log out</Text>
                  </TouchableOpacity>
                </View>
              </>
            ) : null}
          </>
        ) : null}

        <View style={{ height: 30 }} />
      </ScrollView>
      )}
      </View>
      {wide ? rightSidebar : null}
      </View>

      {callOverlay}

      {/* SEARCH */}
      {showSearch ? (
        <View style={styles.srOverlay}>
          <View style={styles.srHeader}>
            <TouchableOpacity onPress={() => setShowSearch(false)}>
              <Ionicons name="arrow-back" size={24} color={BLUE} />
            </TouchableOpacity>
            <TextInput
              style={styles.srInput}
              autoFocus
              placeholder="Search people, posts, #hashtags"
              placeholderTextColor="#65676B"
              value={searchText}
              onChangeText={setSearchText}
            />
            {searchText ? (
              <TouchableOpacity onPress={() => setSearchText("")}>
                <Ionicons name="close-circle" size={20} color="#8A8D91" />
              </TouchableOpacity>
            ) : null}
          </View>

          <View style={styles.srTabs}>
            {["people", "posts"].map((t) => (
              <TouchableOpacity
                key={t}
                style={[styles.srTab, searchTab === t && styles.srTabOn]}
                onPress={() => setSearchTab(t)}
              >
                <Text style={[styles.srTabText, searchTab === t && { color: BLUE }]}>
                  {t === "people" ? "People" : "Posts"}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          <ScrollView contentContainerStyle={styles.feedContent} keyboardShouldPersistTaps="handled">
            {!sq ? (
              <View style={{ padding: 18 }}>
                <Text style={styles.emptyText}>নাম, পোস্টের লেখা বা #হ্যাশট্যাগ লিখে খোঁজো।</Text>
                {trending.length > 0 ? (
                  <View style={[styles.trendRow, { marginTop: 14, justifyContent: "center" }]}>
                    {trending.map(([tag, n]) => (
                      <TouchableOpacity key={tag} style={styles.trendChip} onPress={() => { setSearchText(tag); setSearchTab("posts"); }}>
                        <Text style={styles.trendChipText}>{tag}</Text>
                        <Text style={styles.trendCount}>{n}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                ) : null}
              </View>
            ) : searchTab === "people" ? (
              searchPeople.length === 0 ? (
                <Text style={[styles.emptyText, { padding: 24 }]}>কোনো মানুষ পাওয়া যায়নি।</Text>
              ) : (
                <View style={styles.section}>
                  {searchPeople.map((pp) => (
                    <View key={pp.id} style={styles.personRow}>
                      <TouchableOpacity onPress={() => { setShowSearch(false); openProfile(pp.id); }}>
                        <Avatar name={pp.name} size={52} uri={pp.avatar_url} online={isOnline(pp.id)} />
                      </TouchableOpacity>
                      <View style={styles.personInfo}>
                        <TouchableOpacity onPress={() => { setShowSearch(false); openProfile(pp.id); }}>
                          <Text style={styles.personName}>{pp.name}</Text>
                        </TouchableOpacity>
                        {pp.bio ? <Text style={styles.chatStatus} numberOfLines={1}>{pp.bio}</Text> : null}
                      </View>
                      <TouchableOpacity
                        style={iFollow(pp.id) ? styles.followBtnOff : styles.followBtnOn}
                        onPress={() => toggleFollow(pp.id)}
                      >
                        <Text style={iFollow(pp.id) ? styles.secondaryBtnText : styles.primaryBtnText}>
                          {iFollow(pp.id) ? "Following" : "Follow"}
                        </Text>
                      </TouchableOpacity>
                    </View>
                  ))}
                </View>
              )
            ) : searchPosts.length === 0 ? (
              <Text style={[styles.emptyText, { padding: 24 }]}>কোনো Post পাওয়া যায়নি।</Text>
            ) : (
              searchPosts.map(renderPost)
            )}
          </ScrollView>
        </View>
      ) : null}

      {/* CREATE POST (Facebook style) */}
      {showPostModal ? (
        <View style={styles.srOverlay}>
          <View style={styles.pmHeader}>
            <TouchableOpacity onPress={() => { setShowPostModal(false); setShowFeelings(false); }}>
              <Ionicons name="arrow-back" size={24} color="#050505" />
            </TouchableOpacity>
            <Text style={styles.pmTitle}>Create post</Text>
            <TouchableOpacity
              style={[styles.pmPostBtn, !(postText.trim() || selectedImages.length || selectedVideo) && { opacity: 0.45 }]}
              onPress={createPost}
              disabled={loading || !(postText.trim() || selectedImages.length || selectedVideo)}
            >
              {loading ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.primaryBtnText}>POST</Text>}
            </TouchableOpacity>
          </View>

          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.feedContent}>
            <View style={styles.pmUserRow}>
              <Avatar name={userName} uri={avatarOf(me)} size={46} />
              <View style={{ marginLeft: 10, flex: 1 }}>
                <Text style={styles.postUserName}>
                  {userName}
                  {postFeeling ? <Text style={styles.postSharedTag}> is feeling {postFeeling}</Text> : null}
                  {taggedDraft.length ? <Text style={styles.postSharedTag}> with {taggedDraft.map((t) => t.name).join(", ")}</Text> : null}
                  {postLocation.trim() ? <Text style={styles.postSharedTag}> at 📍 {postLocation.trim()}</Text> : null}
                </Text>
                <TouchableOpacity
                  style={[styles.privacyChip, { alignSelf: "flex-start", marginTop: 4 }]}
                  onPress={() => setPostPrivacy(PRIVACY_ORDER[(PRIVACY_ORDER.indexOf(postPrivacy) + 1) % PRIVACY_ORDER.length])}
                >
                  <Ionicons name={PRIVACY[postPrivacy].icon} size={14} color="#65676B" />
                  <Text style={styles.privacyText}>{PRIVACY[postPrivacy].label}</Text>
                </TouchableOpacity>
              </View>
            </View>

            <View
              style={
                postBg && selectedImages.length === 0 && !selectedVideo
                  ? [styles.pmBgBox, { backgroundColor: postBg }]
                  : null
              }
            >
              <TextInput
                style={[styles.pmInput, postBg && selectedImages.length === 0 && !selectedVideo && styles.pmInputBg]}
                placeholder={`What's on your mind, ${userName}?`}
                placeholderTextColor={postBg && selectedImages.length === 0 && !selectedVideo ? "rgba(255,255,255,0.75)" : "#65676B"}
                value={postText}
                onChangeText={setPostText}
                multiline
                autoFocus
              />
            </View>

            {mentionSuggestions.length > 0 ? (
              <View style={[styles.mentionBox, { marginHorizontal: 14 }]}>
                {mentionSuggestions.map((m) => (
                  <TouchableOpacity key={m.id} style={styles.mentionRow} onPress={() => pickMention(m)}>
                    <Avatar name={m.name} size={28} uri={m.avatar_url} />
                    <Text style={styles.mentionText}>{m.name}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : null}

            {pollDraft ? (
              <View style={styles.pollEdit}>
                <Text style={styles.settingsHeading}>Poll options</Text>
                {pollDraft.map((o, i) => (
                  <View key={i} style={styles.pollEditRow}>
                    <TextInput
                      style={[styles.settingsInput, { flex: 1, marginBottom: 0 }]}
                      placeholder={"Option " + (i + 1)}
                      placeholderTextColor="#8A8D91"
                      value={o}
                      maxLength={60}
                      onChangeText={(v) => setPollDraft((prev) => prev.map((x, j) => (j === i ? v : x)))}
                    />
                    {pollDraft.length > 2 ? (
                      <TouchableOpacity onPress={() => setPollDraft((prev) => prev.filter((_, j) => j !== i))}>
                        <Ionicons name="close-circle" size={22} color="#8A8D91" />
                      </TouchableOpacity>
                    ) : null}
                  </View>
                ))}
                {pollDraft.length < 4 ? (
                  <TouchableOpacity onPress={() => setPollDraft((prev) => [...prev, ""])}>
                    <Text style={styles.pollAdd}>+ Add option</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : null}

            {selectedImages.length === 0 && !selectedVideo && !pollDraft ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.pmColors}>
                {[null, ...STORY_BGS].map((c, i) => (
                  <TouchableOpacity
                    key={String(c) + i}
                    onPress={() => setPostBg(c)}
                    style={[styles.pmDot, { backgroundColor: c || "#fff" }, postBg === c && styles.pmDotOn]}
                  >
                    {!c ? <Text style={{ fontWeight: "bold", color: "#65676B" }}>Aa</Text> : null}
                  </TouchableOpacity>
                ))}
              </ScrollView>
            ) : null}

            {selectedImages.length > 0 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.pmThumbs}>
                {selectedImages.map((a, i) => (
                  <View key={a.uri + i} style={styles.pmThumb}>
                    <Image source={{ uri: a.uri }} style={{ width: "100%", height: "100%" }} resizeMode="cover" />
                    <TouchableOpacity
                      style={styles.pmThumbX}
                      onPress={() => setSelectedImages((prev) => prev.filter((_, j) => j !== i))}
                    >
                      <Ionicons name="close" size={16} color="#fff" />
                    </TouchableOpacity>
                    {i > 0 ? (
                      <TouchableOpacity
                        style={[styles.pmThumbMv, { left: 6 }]}
                        onPress={() => setSelectedImages((prev) => { const n = [...prev]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; return n; })}
                      >
                        <Ionicons name="chevron-back" size={16} color="#fff" />
                      </TouchableOpacity>
                    ) : null}
                    {i < selectedImages.length - 1 ? (
                      <TouchableOpacity
                        style={[styles.pmThumbMv, { right: 6 }]}
                        onPress={() => setSelectedImages((prev) => { const n = [...prev]; [n[i + 1], n[i]] = [n[i], n[i + 1]]; return n; })}
                      >
                        <Ionicons name="chevron-forward" size={16} color="#fff" />
                      </TouchableOpacity>
                    ) : null}
                  </View>
                ))}
                {selectedImages.length < 10 ? (
                  <TouchableOpacity style={[styles.pmThumb, styles.pmThumbAdd]} onPress={pickImage}>
                    <Ionicons name="add" size={34} color={BLUE} />
                  </TouchableOpacity>
                ) : null}
              </ScrollView>
            ) : null}

            {selectedVideo ? (
              <View style={[styles.previewBox, { marginHorizontal: 14 }]}>
                <PostVideo uri={selectedVideo.uri} style={styles.previewVideo} />
                <TouchableOpacity style={styles.removeImage} onPress={() => setSelectedVideo(null)}>
                  <Ionicons name="close" size={18} color="#fff" />
                </TouchableOpacity>
              </View>
            ) : null}

            {showLocation ? (
              <TextInput
                style={[styles.settingsInput, { marginHorizontal: 14, marginTop: 8 }]}
                placeholder="📍 Location (যেমন: Habiganj, Sylhet)"
                placeholderTextColor="#8A8D91"
                value={postLocation}
                onChangeText={setPostLocation}
              />
            ) : null}

            {selectedImages.length > 1 ? (
              <View style={styles.layoutRow}>
                <Text style={styles.pmAddTitle}>Layout</Text>
                {[["classic", "Classic"], ["columns", "Columns"], ["frame", "Frame"]].map(([k, label]) => (
                  <TouchableOpacity key={k} style={[styles.layoutChip, postLayout === k && styles.layoutChipOn]} onPress={() => setPostLayout(k)}>
                    <Text style={[styles.layoutChipText, postLayout === k && { color: BLUE }]}>{label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
            ) : null}

            <View style={styles.pmAddBar}>
              <Text style={styles.pmAddTitle}>Add to your post</Text>
              <View style={styles.pmAddRow}>
                <TouchableOpacity onPress={pickImage}><Ionicons name="images" size={26} color="#45BD62" /></TouchableOpacity>
                <TouchableOpacity onPress={pickVideo}><Ionicons name="videocam" size={27} color="#F3425F" /></TouchableOpacity>
                <TouchableOpacity onPress={() => setShowFeelings((v) => !v)}><Ionicons name="happy" size={26} color="#F7B125" /></TouchableOpacity>
                <TouchableOpacity onPress={() => { setShowGif((v) => !v); setShowFeelings(false); }}><Ionicons name="film" size={26} color="#8E44AD" /></TouchableOpacity>
                <TouchableOpacity onPress={() => setShowLocation((v) => !v)}><Ionicons name="location" size={26} color="#E41E3F" /></TouchableOpacity>
                <TouchableOpacity onPress={() => setShowTagPicker((v) => !v)}><Ionicons name="person-add" size={25} color={BLUE} /></TouchableOpacity>
                <TouchableOpacity
                  onPress={() => {
                    if (selectedImages.length || selectedVideo) { showMessage("Poll এর সাথে ছবি/ভিডিও দেওয়া যায় না", "error"); return; }
                    setPostBg(null);
                    setPollDraft((prev) => (prev ? null : ["", ""]));
                  }}
                >
                  <Ionicons name="stats-chart" size={24} color="#8E44AD" />
                </TouchableOpacity>
              </View>
            </View>

            {showTagPicker ? (
              <View style={styles.feelBox}>
                <Text style={styles.settingsHeading}>Tag friends</Text>
                {otherPeople.length === 0 ? (
                  <Text style={styles.emptyText}>এখনো কেউ নেই।</Text>
                ) : (
                  otherPeople.map((pp) => {
                    const on = taggedDraft.some((t) => t.id === pp.id);
                    return (
                      <TouchableOpacity
                        key={pp.id}
                        style={styles.personRow}
                        onPress={() =>
                          setTaggedDraft((prev) => (on ? prev.filter((t) => t.id !== pp.id) : [...prev, { id: pp.id, name: pp.name }].slice(0, 10)))
                        }
                      >
                        <Avatar name={pp.name} size={40} uri={pp.avatar_url} />
                        <Text style={[styles.personName, { flex: 1, marginLeft: 12 }]}>{pp.name}</Text>
                        <Ionicons name={on ? "checkbox" : "square-outline"} size={24} color={BLUE} />
                      </TouchableOpacity>
                    );
                  })
                )}
              </View>
            ) : null}

            {showGif ? (
              <View style={styles.feelBox}>
                <Text style={styles.settingsHeading}>GIF</Text>
                {!GIPHY_KEY ? (
                  <Text style={styles.settingsHint}>GIF চালু করতে Vercel-এ EXPO_PUBLIC_GIPHY_KEY বসাও (developers.giphy.com থেকে ফ্রি key)।</Text>
                ) : (
                  <>
                    <TextInput
                      style={styles.settingsInput}
                      placeholder="Search GIFs"
                      placeholderTextColor="#8A8D91"
                      value={gifQ}
                      onChangeText={setGifQ}
                    />
                    {gifLoading ? <ActivityIndicator color={BLUE} /> : null}
                    <View style={styles.gifGrid}>
                      {gifList.map((g) => (
                        <TouchableOpacity
                          key={g.id}
                          style={styles.gifCell}
                          onPress={() => {
                            setSelectedImages([{ uri: g.url, remote: true }]);
                            setSelectedVideo(null);
                            setPostBg(null);
                            setShowGif(false);
                          }}
                        >
                          <Image source={{ uri: g.thumb }} style={{ width: "100%", height: "100%" }} resizeMode="cover" />
                        </TouchableOpacity>
                      ))}
                    </View>
                  </>
                )}
              </View>
            ) : null}

            {showFeelings ? (
              <View style={styles.feelBox}>
                <Text style={styles.settingsHeading}>How are you feeling?</Text>
                <View style={styles.feelGrid}>
                  {FEELINGS.map(([emoji, label]) => (
                    <TouchableOpacity
                      key={label}
                      style={[styles.feelItem, postFeeling === emoji + " " + label && styles.feelItemOn]}
                      onPress={() => { setPostFeeling(emoji + " " + label); setShowFeelings(false); }}
                    >
                      <Text style={styles.feelEmoji}>{emoji}</Text>
                      <Text style={styles.feelLabel}>{label}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                {postFeeling ? (
                  <TouchableOpacity style={styles.secondaryBtn} onPress={() => { setPostFeeling(null); setShowFeelings(false); }}>
                    <Text style={styles.secondaryBtnText}>Remove feeling</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : null}
          </ScrollView>
        </View>
      ) : null}

      {/* WHO REACTED */}
      {reactList ? (
        <View style={[styles.mmOverlay, { zIndex: 200 }]}>
          <Pressable style={styles.mmBackdrop} onPress={() => setReactList(null)} />
          <View style={[styles.mmCard, { maxHeight: "70%", padding: 14 }]}>
            <Text style={styles.sectionTitle}>Reactions</Text>
            <ScrollView>
              {likeRows.filter((r) => String(r.post_id) === String(reactList)).map((r) => {
                const u = profileMap[r.user_id] || { name: "ShakilHub User" };
                const emoji = REACTIONS.find((x) => x.key === (r.reaction || "like"))?.emoji || "👍";
                return (
                  <TouchableOpacity
                    key={r.user_id}
                    style={styles.personRow}
                    onPress={() => { setReactList(null); openProfile(r.user_id); }}
                  >
                    <Avatar name={u.name} size={44} uri={u.avatar_url} online={isOnline(r.user_id)} />
                    <View style={styles.personInfo}>
                      <Text style={styles.personName}>{r.user_id === me ? "You" : u.name}</Text>
                    </View>
                    <Text style={{ fontSize: 26 }}>{emoji}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        </View>
      ) : null}

      {/* PHOTO VIEWER */}
      {photoViewer ? (
        <View style={[styles.overlay, { zIndex: 260 }]}>
          <View style={styles.pvInner}>
            <Image
              source={{ uri: photoViewer.list[photoViewer.index] }}
              style={styles.sFill}
              resizeMode="contain"
            />
            <View style={styles.pvTop}>
              <TouchableOpacity onPress={() => setPhotoViewer(null)}>
                <Ionicons name="close" size={30} color="#fff" />
              </TouchableOpacity>
              <Text style={styles.pvCount}>{photoViewer.index + 1} / {photoViewer.list.length}</Text>
            </View>
            {photoViewer.list.length > 1 ? (
              <>
                <TouchableOpacity
                  style={[styles.pvArrow, { left: 8 }]}
                  onPress={() => setPhotoViewer((v) => ({ ...v, index: (v.index - 1 + v.list.length) % v.list.length }))}
                >
                  <Ionicons name="chevron-back" size={30} color="#fff" />
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.pvArrow, { right: 8 }]}
                  onPress={() => setPhotoViewer((v) => ({ ...v, index: (v.index + 1) % v.list.length }))}
                >
                  <Ionicons name="chevron-forward" size={30} color="#fff" />
                </TouchableOpacity>
              </>
            ) : null}
          </View>
        </View>
      ) : null}

      {/* OPEN A POST FROM A LINK */}
      {deepPostId ? (
        <View style={styles.srOverlay}>
          <View style={styles.srHeader}>
            <TouchableOpacity onPress={() => { setDeepPostId(null); clearUrl(); }}>
              <Ionicons name="arrow-back" size={24} color={BLUE} />
            </TouchableOpacity>
            <Text style={styles.pmTitle}>Post</Text>
          </View>
          <ScrollView contentContainerStyle={styles.feedContent}>
            {postById(deepPostId) && canSee(postById(deepPostId)) ? (
              renderPost(postById(deepPostId))
            ) : (
              <View style={styles.emptyFeed}>
                <Text style={styles.emptyText}>এই Post টি পাওয়া যাচ্ছে না, অথবা তুমি এটা দেখতে পারবে না।</Text>
              </View>
            )}
          </ScrollView>
        </View>
      ) : null}

      {/* NEW HIGHLIGHT */}
      {showHlNew ? (
        <View style={[styles.mmOverlay, { zIndex: 220 }]}>
          <Pressable style={styles.mmBackdrop} onPress={() => setShowHlNew(false)} />
          <View style={[styles.mmCard, { maxHeight: "80%", padding: 14 }]}>
            <Text style={styles.sectionTitle}>New highlight</Text>
            <TextInput
              style={styles.settingsInput}
              placeholder="নাম (যেমন: Trip, Friends)"
              placeholderTextColor="#8A8D91"
              value={hlTitle}
              onChangeText={setHlTitle}
              maxLength={20}
            />
            {stories.filter((st) => st.user_id === me).length === 0 ? (
              <Text style={styles.emptyText}>
                Highlight বানাতে আগে একটা Story দাও। Story ২৪ ঘণ্টার মধ্যে থাকলেই এখানে বেছে নেওয়া যায়।
              </Text>
            ) : (
              <ScrollView style={{ maxHeight: 300 }}>
                <View style={styles.photoGrid}>
                  {stories.filter((st) => st.user_id === me).map((st) => (
                    <TouchableOpacity key={st.id} style={styles.photoCell} onPress={() => setHlSel((prev) => ({ ...prev, [st.id]: !prev[st.id] }))}>
                      {st.image_url ? (
                        <Image source={{ uri: st.image_url }} style={{ width: "100%", height: "100%" }} resizeMode="cover" />
                      ) : (
                        <View style={{ flex: 1, backgroundColor: st.bg_color || "#111", alignItems: "center", justifyContent: "center" }}>
                          <Ionicons name={st.video_url ? "play" : "text"} size={24} color="#fff" />
                        </View>
                      )}
                      {hlSel[st.id] ? (
                        <View style={styles.hlCheck}>
                          <Ionicons name="checkmark-circle" size={26} color={BLUE} />
                        </View>
                      ) : null}
                    </TouchableOpacity>
                  ))}
                </View>
              </ScrollView>
            )}
            <TouchableOpacity style={[styles.primaryBtnWide, { marginTop: 10 }]} onPress={createHighlightFromStories}>
              <Text style={styles.primaryBtnText}>Add to profile</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : null}

      {/* HIGHLIGHT VIEWER */}
      {hlViewer ? (
        <View style={[styles.overlay, { zIndex: 270 }]}>
          <View style={styles.overlayInner}>
            {(() => {
              const it = hlViewer.hl.items[hlViewer.index] || {};
              return (
                <View style={styles.sMedia}>
                  {it.image_url ? <Image source={{ uri: it.image_url }} style={styles.sFill} resizeMode="contain" /> : null}
                  {it.video_url ? <StoryVideo key={hlViewer.hl.id + hlViewer.index} uri={it.video_url} /> : null}
                  {!it.image_url && !it.video_url ? (
                    <View style={[styles.sFill, { backgroundColor: it.bg_color || BLUE, alignItems: "center", justifyContent: "center", padding: 24 }]}>
                      <Text style={styles.sBigText}>{it.text_content}</Text>
                    </View>
                  ) : null}
                </View>
              );
            })()}
            <View style={styles.sTapRow}>
              <Pressable style={{ flex: 1 }} onPress={() => setHlViewer((v) => (v.index > 0 ? { ...v, index: v.index - 1 } : v))} />
              <Pressable style={{ flex: 2 }} onPress={() => setHlViewer((v) => (v.index < v.hl.items.length - 1 ? { ...v, index: v.index + 1 } : null))} />
            </View>
            <View style={styles.sTop} pointerEvents="box-none">
              <View style={styles.sBars}>
                {hlViewer.hl.items.map((_, i) => (
                  <View key={i} style={styles.sBarBg}>
                    <View style={[styles.sBarFill, { width: i <= hlViewer.index ? "100%" : "0%" }]} />
                  </View>
                ))}
              </View>
              <View style={styles.sHead}>
                <Text style={styles.sUserName}>⭐ {hlViewer.hl.title}</Text>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
                  {hlViewer.hl.user_id === me ? (
                    <TouchableOpacity onPress={() => deleteHighlight(hlViewer.hl)}>
                      <Ionicons name="trash-outline" size={24} color="#fff" />
                    </TouchableOpacity>
                  ) : null}
                  <TouchableOpacity onPress={() => setHlViewer(null)}>
                    <Ionicons name="close" size={30} color="#fff" />
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          </View>
        </View>
      ) : null}

      {/* SHARE POST */}
      {shareTarget ? (
        <View style={[styles.mmOverlay, { zIndex: 200 }]}>
          <Pressable style={styles.mmBackdrop} onPress={() => setShareTarget(null)} />
          <View style={[styles.mmCard, { padding: 14 }]}>
            <Text style={styles.settingsHeading}>Share post</Text>
            <TextInput
              style={styles.settingsInput}
              placeholder="কিছু লিখো (ঐচ্ছিক)..."
              placeholderTextColor="#65676B"
              value={shareCaption}
              onChangeText={setShareCaption}
              multiline
            />
            <View style={styles.postEditBtns}>
              <TouchableOpacity style={styles.secondaryBtn} onPress={() => setShareTarget(null)}>
                <Text style={styles.secondaryBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.primaryBtn} onPress={sharePost} disabled={loading}>
                {loading ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.primaryBtnText}>Share now</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      ) : null}

      {/* REPORT */}
      {reportTarget ? (
        <View style={[styles.mmOverlay, { zIndex: 200 }]}>
          <Pressable style={styles.mmBackdrop} onPress={() => setReportTarget(null)} />
          <View style={styles.mmCard}>
            <Text style={[styles.settingsHeading, { paddingHorizontal: 18, paddingTop: 6 }]}>কেন Report করছো?</Text>
            {REPORT_REASONS.map((r) => (
              <TouchableOpacity key={r} style={styles.mmRow} onPress={() => submitReport(r)}>
                <Text style={styles.mmRowText}>{r}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      ) : null}

      {/* CREATE STORY */}
      {creating ? (
        <View style={styles.overlay}>
          <View style={styles.overlayInner}>
            <View style={styles.ovHeader}>
              <TouchableOpacity onPress={() => { setCreating(false); resetStoryDraft(); }}>
                <Ionicons name="close" size={28} color="#fff" />
              </TouchableOpacity>
              <Text style={styles.ovTitle}>Create story</Text>
              <View style={{ width: 28 }} />
            </View>

            {noticeBar}

            {!sDraft.mode ? (
              <View style={styles.ovChoose}>
                <TouchableOpacity style={[styles.ovBtn, { backgroundColor: BLUE }]} onPress={pickStoryMedia}>
                  <Ionicons name="images" size={32} color="#fff" />
                  <Text style={styles.ovBtnText}>Photo / Video story</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.ovBtn, { backgroundColor: "#8E44AD" }]}
                  onPress={() => setSDraft((d) => ({ ...d, mode: "text" }))}
                >
                  <Text style={styles.ovAa}>Aa</Text>
                  <Text style={styles.ovBtnText}>Text story</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={styles.ovPreviewWrap}>
                <View style={[styles.ovPreview, sDraft.mode === "text" && { backgroundColor: sDraft.bg }]}>
                  {sDraft.mode === "photo" ? (
                    <Image source={{ uri: sDraft.asset.uri }} style={styles.sFill} resizeMode="contain" />
                  ) : null}
                  {sDraft.mode === "video" ? <StoryVideo uri={sDraft.asset.uri} /> : null}
                  {sDraft.mode === "text" ? (
                    <TextInput
                      style={styles.ovTextInput}
                      placeholder="কিছু লিখো..."
                      placeholderTextColor="rgba(255,255,255,0.7)"
                      value={sDraft.text}
                      onChangeText={(v) => setSDraft((d) => ({ ...d, text: v }))}
                      multiline
                      maxLength={200}
                    />
                  ) : null}
                </View>

                {sDraft.mode === "text" ? (
                  <View style={styles.ovColors}>
                    {STORY_BGS.map((c) => (
                      <TouchableOpacity
                        key={c}
                        onPress={() => setSDraft((d) => ({ ...d, bg: c }))}
                        style={[styles.ovDot, { backgroundColor: c }, sDraft.bg === c && styles.ovDotOn]}
                      />
                    ))}
                  </View>
                ) : null}

                <View style={styles.ovActions}>
                  <TouchableOpacity style={styles.ovGhost} onPress={resetStoryDraft}>
                    <Text style={styles.ovGhostText}>Back</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.ovShare} onPress={shareStory} disabled={loading}>
                    {loading ? <ActivityIndicator color="#fff" /> : <Text style={styles.ovShareText}>Share to story</Text>}
                  </TouchableOpacity>
                </View>
              </View>
            )}
          </View>
        </View>
      ) : null}

      {/* STORY VIEWER */}
      {viewer && curStory ? (
        <View style={styles.overlay}>
          <View style={styles.overlayInner}>
            <View style={styles.sMedia}>
              {curStory.image_url ? (
                <Image source={{ uri: curStory.image_url }} style={styles.sFill} resizeMode="contain" />
              ) : null}
              {curStory.video_url ? <StoryVideo key={curStory.id} uri={curStory.video_url} /> : null}
              {!curStory.image_url && !curStory.video_url ? (
                <View style={[styles.sFill, { backgroundColor: curStory.bg_color || BLUE, alignItems: "center", justifyContent: "center", padding: 24 }]}>
                  <Text style={styles.sBigText}>{curStory.text_content}</Text>
                </View>
              ) : null}
            </View>

            <View style={styles.sTapRow}>
              <Pressable style={{ flex: 1 }} onPress={prevStory} />
              <Pressable style={{ flex: 2 }} onPress={nextStory} />
            </View>

            {flyEmoji ? (
              <View style={styles.flyWrap} pointerEvents="none">
                <Text style={styles.flyText}>{flyEmoji}</Text>
              </View>
            ) : null}

            {storyToast ? (
              <View style={styles.svToast} pointerEvents="none">
                <Text style={styles.svToastText}>{storyToast}</Text>
              </View>
            ) : null}

            <View style={styles.svBottom} pointerEvents="box-none">
              {curStory.user_id === me ? (
                <TouchableOpacity
                  style={styles.svStats}
                  onPress={() => { fetchStoryExtras(); setShowViewers(true); }}
                >
                  <Ionicons name="eye" size={20} color="#fff" />
                  <Text style={styles.svStatsText}>{sViews.length} viewers</Text>
                  {sReacts.length > 0 ? (
                    <Text style={styles.svStatsText}>
                      {"  •  "}{Array.from(new Set(sReacts.map((r) => r.emoji))).join("")} {sReacts.length}
                    </Text>
                  ) : null}
                  <Ionicons name="chevron-up" size={18} color="#fff" style={{ marginLeft: "auto" }} />
                </TouchableOpacity>
              ) : (
                <>
                  <View style={styles.svReacts}>
                    {MSG_REACTIONS.map((e) => (
                      <TouchableOpacity
                        key={e}
                        style={[styles.svEmoji, myStoryReact?.emoji === e && styles.svEmojiOn]}
                        onPress={() => reactToStory(e)}
                      >
                        <Text style={{ fontSize: 30 }}>{e}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                  <View style={styles.svReplyRow}>
                    <TextInput
                      style={styles.svInput}
                      placeholder={"Reply to " + (profileMap[curStory.user_id]?.name || curStory.user_name) + "..."}
                      placeholderTextColor="rgba(255,255,255,0.7)"
                      value={storyReply}
                      onChangeText={setStoryReply}
                      onFocus={() => setStoryPaused(true)}
                      onBlur={() => setStoryPaused(false)}
                      onSubmitEditing={sendStoryReply}
                      returnKeyType="send"
                    />
                    <TouchableOpacity onPress={sendStoryReply}>
                      <Ionicons name="send" size={24} color="#fff" />
                    </TouchableOpacity>
                  </View>
                </>
              )}
            </View>

            {hlPicker ? (
              <View style={styles.vwSheet}>
                <View style={styles.vwHead}>
                  <Text style={styles.vwTitle}>Add to highlight</Text>
                  <TouchableOpacity onPress={() => { setHlPicker(null); setStoryPaused(false); }}>
                    <Ionicons name="close" size={26} color="#050505" />
                  </TouchableOpacity>
                </View>
                <ScrollView keyboardShouldPersistTaps="handled">
                  {highlights.filter((h) => h.user_id === me).map((h) => (
                    <TouchableOpacity key={h.id} style={styles.personRow} onPress={() => addToHighlight(h, hlPicker)}>
                      <View style={styles.hlCircleSm}><Ionicons name="star" size={20} color="#F7B125" /></View>
                      <View style={styles.personInfo}>
                        <Text style={styles.personName}>{h.title}</Text>
                        <Text style={styles.chatStatus}>{(h.items || []).length} stories</Text>
                      </View>
                      <Ionicons name="add-circle" size={26} color={BLUE} />
                    </TouchableOpacity>
                  ))}
                  <Text style={styles.detailLabel}>New highlight</Text>
                  <TextInput
                    style={styles.settingsInput}
                    placeholder="Title (যেমন: Trip, Friends)"
                    placeholderTextColor="#8A8D91"
                    value={hlTitle}
                    onChangeText={setHlTitle}
                  />
                  <TouchableOpacity style={styles.primaryBtnWide} onPress={() => createHighlight(hlTitle, hlPicker)}>
                    <Text style={styles.primaryBtnText}>Create & add</Text>
                  </TouchableOpacity>
                </ScrollView>
              </View>
            ) : null}

            {showViewers ? (
              <View style={styles.vwSheet}>
                <View style={styles.vwHead}>
                  <Text style={styles.vwTitle}>Story views ({sViews.length})</Text>
                  <TouchableOpacity onPress={() => setShowViewers(false)}>
                    <Ionicons name="close" size={26} color="#050505" />
                  </TouchableOpacity>
                </View>
                <ScrollView>
                  {sViews.length === 0 ? (
                    <Text style={styles.emptyText}>এখনো কেউ দেখেনি।</Text>
                  ) : (
                    sViews
                      .slice()
                      .sort((x, y) => new Date(y.created_at) - new Date(x.created_at))
                      .map((v) => {
                        const u = profileMap[v.viewer_id] || { name: "ShakilHub User" };
                        const r = sReacts.find((x) => x.user_id === v.viewer_id);
                        return (
                          <View key={v.viewer_id} style={styles.personRow}>
                            <Avatar name={u.name} size={44} uri={u.avatar_url} online={isOnline(v.viewer_id)} />
                            <View style={styles.personInfo}>
                              <Text style={styles.personName}>{u.name}</Text>
                              <Text style={styles.chatStatus}>{formatDate(v.created_at)}</Text>
                            </View>
                            {r ? <Text style={{ fontSize: 26 }}>{r.emoji}</Text> : null}
                          </View>
                        );
                      })
                  )}
                </ScrollView>
              </View>
            ) : null}

            <View style={styles.sTop} pointerEvents="box-none">
              <View style={styles.sBars}>
                {curGroup.list.map((st, i) => (
                  <View key={st.id} style={styles.sBarBg}>
                    <View
                      style={[
                        styles.sBarFill,
                        { width: i < viewer.si ? "100%" : i === viewer.si ? storyProgress * 100 + "%" : "0%" },
                      ]}
                    />
                  </View>
                ))}
              </View>

              <View style={styles.sHead}>
                <TouchableOpacity
                  style={styles.sUser}
                  onPress={() => { const uid = curStory.user_id; closeStory(); openProfile(uid); }}
                >
                  <Avatar name={profileMap[curStory.user_id]?.name || curStory.user_name} size={38} uri={avatarOf(curStory.user_id)} />
                  <View style={{ marginLeft: 10 }}>
                    <Text style={styles.sUserName}>
                      {curStory.user_id === me ? "Your story" : profileMap[curStory.user_id]?.name || curStory.user_name}
                    </Text>
                    <Text style={styles.sTime}>{formatDate(curStory.created_at)}</Text>
                  </View>
                </TouchableOpacity>

                <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
                  {curStory.user_id === me ? (
                    <>
                      <TouchableOpacity onPress={() => { setStoryPaused(true); setHlTitle(""); setHlPicker(curStory); }}>
                        <Ionicons name="star-outline" size={24} color="#fff" />
                      </TouchableOpacity>
                      <TouchableOpacity onPress={() => deleteStory(curStory.id)}>
                        <Ionicons name="trash-outline" size={24} color="#fff" />
                      </TouchableOpacity>
                    </>
                  ) : null}
                  <TouchableOpacity onPress={closeStory}>
                    <Ionicons name="close" size={30} color="#fff" />
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  app: { flex: 1, backgroundColor: "#F0F2F5" },
  center: { justifyContent: "center", alignItems: "center", padding: 25 },
  loadingText: { color: "#65676B", marginTop: 10 },

  // HEADER
  header: { height: 58, backgroundColor: "#FFFFFF", paddingHorizontal: 14, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  headerLogoImg: { height: 36, width: 136 },
  authLogoImg: { height: 76, width: 288 },
  headerLogo: { fontSize: 27, fontWeight: "bold", color: BLUE },
  logoHub: { color: "#00C6FF" },
  headerActions: { flexDirection: "row", gap: 10 },
  headerIcon: { backgroundColor: "#E4E6EB", width: 40, height: 40, borderRadius: 20, justifyContent: "center", alignItems: "center" },
  badge: { position: "absolute", top: -3, right: -3, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: "#E41E3F", alignItems: "center", justifyContent: "center", paddingHorizontal: 4 },
  badgeText: { color: "#fff", fontSize: 10, fontWeight: "bold" },

  // TAB BAR
  tabBar: { flexDirection: "row", backgroundColor: "#FFFFFF", borderBottomWidth: 1, borderBottomColor: "#E4E6EB" },
  tabItem: { flex: 1, height: 48, alignItems: "center", justifyContent: "center", borderBottomWidth: 3, borderBottomColor: "transparent" },
  tabItemActive: { borderBottomColor: BLUE },

  feedScroll: { flex: 1 },
  feedContent: { width: "100%", maxWidth: 620, alignSelf: "center" },

  // COMPOSER
  composer: { backgroundColor: "#FFFFFF", paddingHorizontal: 14, paddingTop: 12, paddingBottom: 6, marginTop: 8, marginBottom: 8 },
  composerTop: { flexDirection: "row", alignItems: "center", minHeight: 50 },
  postInput: { flex: 1, marginLeft: 10, fontSize: 16, color: "#050505", minHeight: 42, paddingVertical: 8, ...(Platform.OS === "web" ? { outlineStyle: "none" } : {}) },
  previewBox: { position: "relative", marginTop: 10 },
  previewImage: { width: "100%", height: 260, borderRadius: 9, backgroundColor: "#F0F2F5", resizeMode: "contain" },
  previewVideo: { width: "100%", height: 260, borderRadius: 9, backgroundColor: "#000" },
  removeImage: { position: "absolute", right: 10, top: 10, backgroundColor: "rgba(0,0,0,0.65)", width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  composerDivider: { height: 1, backgroundColor: "#E4E6EB", marginTop: 8, marginBottom: 6 },
  composerActions: { flexDirection: "row", alignItems: "center" },
  composerAction: { flex: 1, flexDirection: "row", paddingVertical: 8, alignItems: "center", justifyContent: "center", gap: 6 },
  composerActionText: { color: "#65676B", fontSize: 14, fontWeight: "600" },
  postButton: { backgroundColor: BLUE, paddingHorizontal: 22, paddingVertical: 8, borderRadius: 6, minWidth: 70, alignItems: "center" },
  postButtonText: { color: "#FFFFFF", fontWeight: "bold", fontSize: 15 },

  // STORIES
  storySection: { backgroundColor: "#FFFFFF", paddingVertical: 12, paddingHorizontal: 8, marginBottom: 8 },
  storyItem: { alignItems: "center", width: 76, marginRight: 4 },
  storyAdd: { width: 60, height: 60, borderRadius: 30, backgroundColor: "#E7F3FF", alignItems: "center", justifyContent: "center" },
  storyRing: { width: 60, height: 60, borderRadius: 30, borderWidth: 3, borderColor: BLUE, alignItems: "center", justifyContent: "center" },
  storyName: { fontSize: 11, color: "#65676B", marginTop: 5, maxWidth: 70 },

  // STORIES (cards, create, viewer)
  sCard: { width: 108, height: 184, borderRadius: 12, overflow: "hidden", marginRight: 8, backgroundColor: "#E4E6EB" },
  sFill: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, width: "100%", height: "100%" },
  sCreateTop: { position: "absolute", top: 0, left: 0, right: 0, height: 132, overflow: "hidden" },
  sCreateBottom: { position: "absolute", bottom: 0, left: 0, right: 0, height: 52, backgroundColor: "#fff", alignItems: "center", justifyContent: "flex-end", paddingBottom: 6 },
  sCreateText: { fontSize: 13, fontWeight: "bold", color: "#050505" },
  sPlus: { position: "absolute", top: 114, left: 36, width: 36, height: 36, borderRadius: 18, backgroundColor: BLUE, borderWidth: 3, borderColor: "#fff", alignItems: "center", justifyContent: "center" },
  sRing: { position: "absolute", top: 8, left: 8, borderWidth: 3, borderRadius: 22, padding: 1, backgroundColor: "#fff" },
  sName: { position: "absolute", left: 8, right: 8, bottom: 8, color: "#fff", fontSize: 12, fontWeight: "bold", textShadowColor: "rgba(0,0,0,0.6)", textShadowRadius: 4 },
  sCardText: { color: "#fff", fontSize: 13, fontWeight: "bold", textAlign: "center" },
  overlay: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "#000", zIndex: 100, alignItems: "center" },
  overlayInner: { flex: 1, width: "100%", maxWidth: 480 },
  ovHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 14 },
  ovTitle: { color: "#fff", fontSize: 18, fontWeight: "bold" },
  ovChoose: { flex: 1, flexDirection: "row", gap: 14, padding: 16, alignItems: "center", justifyContent: "center" },
  ovBtn: { flex: 1, height: 220, borderRadius: 16, alignItems: "center", justifyContent: "center", gap: 10 },
  ovBtnText: { color: "#fff", fontWeight: "bold", fontSize: 15, textAlign: "center" },
  ovAa: { color: "#fff", fontSize: 34, fontWeight: "bold" },
  ovPreviewWrap: { flex: 1, padding: 12 },
  ovPreview: { flex: 1, borderRadius: 16, overflow: "hidden", backgroundColor: "#111", alignItems: "center", justifyContent: "center" },
  ovTextInput: { width: "100%", color: "#fff", fontSize: 26, fontWeight: "bold", textAlign: "center", padding: 20, ...(Platform.OS === "web" ? { outlineStyle: "none" } : {}) },
  ovColors: { flexDirection: "row", justifyContent: "center", gap: 10, paddingVertical: 12 },
  ovDot: { width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: "transparent" },
  ovDotOn: { borderColor: "#fff" },
  ovActions: { flexDirection: "row", gap: 10, paddingTop: 8 },
  ovGhost: { paddingVertical: 13, paddingHorizontal: 22, borderRadius: 9, backgroundColor: "#3A3B3C" },
  ovGhostText: { color: "#fff", fontWeight: "bold" },
  ovShare: { flex: 1, paddingVertical: 13, borderRadius: 9, backgroundColor: BLUE, alignItems: "center" },
  ovShareText: { color: "#fff", fontWeight: "bold", fontSize: 15 },
  sMedia: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "#000" },
  sTapRow: { position: "absolute", top: 90, left: 0, right: 0, bottom: 170, flexDirection: "row" },
  sTop: { position: "absolute", top: 0, left: 0, right: 0, padding: 10, zIndex: 5 },
  sBars: { flexDirection: "row", gap: 4 },
  sBarBg: { flex: 1, height: 3, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.35)", overflow: "hidden" },
  sBarFill: { height: 3, backgroundColor: "#fff" },
  sHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 12 },
  sUser: { flexDirection: "row", alignItems: "center" },
  sUserName: { color: "#fff", fontWeight: "bold", fontSize: 15 },
  sTime: { color: "#D0D3D8", fontSize: 12 },
  svBottom: { position: "absolute", left: 0, right: 0, bottom: 0, padding: 12, zIndex: 6 },
  svStats: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "rgba(0,0,0,0.55)", borderRadius: 14, paddingVertical: 12, paddingHorizontal: 14 },
  svStatsText: { color: "#fff", fontSize: 14, fontWeight: "600" },
  svReacts: { flexDirection: "row", justifyContent: "space-around", marginBottom: 10 },
  svEmoji: { padding: 6, borderRadius: 24 },
  svEmojiOn: { backgroundColor: "rgba(255,255,255,0.28)" },
  svReplyRow: { flexDirection: "row", alignItems: "center", gap: 10, borderWidth: 1, borderColor: "rgba(255,255,255,0.6)", borderRadius: 26, paddingHorizontal: 16, backgroundColor: "rgba(0,0,0,0.35)" },
  svInput: { flex: 1, color: "#fff", fontSize: 15, paddingVertical: 12, ...(Platform.OS === "web" ? { outlineStyle: "none" } : {}) },
  svToast: { position: "absolute", left: 0, right: 0, bottom: 190, alignItems: "center", zIndex: 8 },
  svToastText: { backgroundColor: "rgba(0,0,0,0.75)", color: "#fff", paddingHorizontal: 14, paddingVertical: 8, borderRadius: 16, fontSize: 13, overflow: "hidden" },
  flyWrap: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center", zIndex: 7 },
  flyText: { fontSize: 110 },
  vwSheet: { position: "absolute", left: 0, right: 0, bottom: 0, maxHeight: "65%", backgroundColor: "#FFFFFF", borderTopLeftRadius: 18, borderTopRightRadius: 18, padding: 14, zIndex: 20 },
  vwHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 6 },
  vwTitle: { fontSize: 18, fontWeight: "bold", color: "#050505" },
  sBigText: { color: "#fff", fontSize: 30, fontWeight: "bold", textAlign: "center" },

  // POST CARD
  postCard: { backgroundColor: "#FFFFFF", marginBottom: 8, paddingTop: 12, paddingBottom: 0, overflow: "hidden", borderRadius: Platform.OS === "web" ? 8 : 0 },
  fbActionBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 14, paddingVertical: 4, minHeight: 48 },
  fbActionLeft: { flexDirection: "row", alignItems: "center", gap: 6 },
  fbAction: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 10, paddingRight: 14 },
  fbCount: { color: "#65676B", fontSize: 14, fontWeight: "600" },
  myReactionEmoji: { fontSize: 20 },
  likeWrap: { position: "relative" },
  reactionPicker: { position: "absolute", bottom: 46, left: 0, zIndex: 20, elevation: 10, flexDirection: "row", backgroundColor: "#FFFFFF", borderRadius: 30, paddingHorizontal: 6, paddingVertical: 4, shadowColor: "#000", shadowOpacity: 0.2, shadowRadius: 8, shadowOffset: { width: 0, height: 2 } },
  reactionOption: { paddingHorizontal: 5, paddingVertical: 2 },
  reactionEmoji: { fontSize: 30 },
  reactionSummary: { flexDirection: "row", alignItems: "center", gap: 6 },
  reactionIcons: { flexDirection: "row", alignItems: "center" },
  reactionIconCircle: { width: 22, height: 22, borderRadius: 11, backgroundColor: "#FFFFFF", borderWidth: 1.5, borderColor: "#FFFFFF", alignItems: "center", justifyContent: "center" },
  reactionIconText: { fontSize: 15 },
  postHeader: { flexDirection: "row", alignItems: "center", paddingHorizontal: 14 },
  postUserInfo: { flex: 1, marginLeft: 10 },
  postUserName: { fontSize: 15, fontWeight: "bold", color: "#050505" },
  postMetaRow: { flexDirection: "row", alignItems: "center", marginTop: 2 },
  postTime: { fontSize: 12, color: "#65676B" },
  moreButton: { padding: 6 },
  menuRow: { flexDirection: "row", alignItems: "center", gap: 10, marginHorizontal: 14, marginTop: 8, padding: 12, backgroundColor: "#F0F2F5", borderRadius: 8 },
  menuRowText: { color: "#E41E3F", fontWeight: "600", fontSize: 14 },
  postContent: { color: "#050505", fontSize: 16, lineHeight: 23, marginTop: 12, marginBottom: 12, paddingHorizontal: 14 },
  postImage: { width: "100%", backgroundColor: "#E4E6EB", marginTop: 4 },
  videoBox: { width: "100%", backgroundColor: "#000", marginTop: 4, overflow: "hidden" },
  postVideo: { width: "100%" },

  // COMMENTS
  commentsBox: { paddingVertical: 10, paddingHorizontal: 14, borderTopWidth: 1, borderTopColor: "#E4E6EB" },
  commentRow: { flexDirection: "row", marginBottom: 10 },
  commentBubbleWrap: { flex: 1, marginLeft: 8 },
  commentItem: { backgroundColor: "#F0F2F5", paddingVertical: 8, paddingHorizontal: 12, borderRadius: 16, alignSelf: "flex-start", maxWidth: "100%" },
  commentUser: { fontSize: 13, fontWeight: "bold", color: "#050505" },
  commentContent: { fontSize: 14, color: "#050505", marginTop: 2 },
  commentDate: { fontSize: 11, color: "#65676B", marginTop: 3, marginLeft: 12 },
  noComments: { color: "#65676B", fontSize: 13, paddingVertical: 8 },
  commentInputRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4 },
  commentInput: { flex: 1, backgroundColor: "#F0F2F5", borderRadius: 20, paddingHorizontal: 14, paddingVertical: 9, color: "#050505", ...(Platform.OS === "web" ? { outlineStyle: "none" } : {}) },
  commentSend: { padding: 6 },

  // SECTIONS
  section: { backgroundColor: "#FFFFFF", padding: 14, marginTop: 8, marginBottom: 8 },
  sectionTitle: { fontSize: 20, fontWeight: "bold", color: "#050505", marginBottom: 6 },

  // FRIENDS
  personRow: { flexDirection: "row", alignItems: "center", paddingVertical: 10 },
  personInfo: { flex: 1, marginLeft: 12 },
  personName: { fontSize: 16, fontWeight: "bold", color: "#050505" },
  personButtons: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 },
  primaryBtn: { flex: 1, minWidth: 92, backgroundColor: BLUE, paddingVertical: 9, borderRadius: 7, alignItems: "center" },
  primaryBtnText: { color: "#fff", fontWeight: "bold", fontSize: 14 },
  secondaryBtn: { flex: 1, minWidth: 92, backgroundColor: "#E4E6EB", paddingVertical: 9, borderRadius: 7, alignItems: "center" },
  secondaryBtnText: { color: "#050505", fontWeight: "bold", fontSize: 14 },

  // NOTIFICATIONS
  notifRow: { flexDirection: "row", alignItems: "center", paddingVertical: 10 },
  notifIcon: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  notifInfo: { flex: 1, marginLeft: 12 },
  notifText: { fontSize: 14, color: "#050505", lineHeight: 20 },
  notifName: { fontWeight: "bold" },
  notifTime: { fontSize: 12, color: BLUE, marginTop: 2 },

  // PROFILE
  profileBack: { flexDirection: "row", alignItems: "center", gap: 6, padding: 12, backgroundColor: "#fff", marginTop: 8 },
  profileBackText: { color: BLUE, fontWeight: "bold", fontSize: 15 },
  profileTop: { backgroundColor: "#fff", paddingBottom: 66, marginTop: 8 },
  coverImage: { width: "100%", height: 210 },
  coverCam: { position: "absolute", right: 12, top: 160, zIndex: 5, backgroundColor: "rgba(0,0,0,0.6)", width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  avatarWrap: { position: "absolute", top: 150, left: 0, right: 0, alignItems: "center" },
  avatarRing: { padding: 4, backgroundColor: "#fff", borderRadius: 70 },
  avatarCam: { position: "absolute", bottom: 4, left: "50%", marginLeft: 26, backgroundColor: "#E4E6EB", width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  profileSpinner: { position: "absolute", top: 90, alignSelf: "center" },
  profileInfo: { backgroundColor: "#fff", alignItems: "center", paddingHorizontal: 20, paddingBottom: 18 },
  profileName: { fontSize: 22, fontWeight: "bold", color: "#050505", marginTop: 4 },
  profileEmail: { fontSize: 13, color: "#65676B", marginTop: 3 },
  detailRow: { flexDirection: "row", alignItems: "center", paddingVertical: 8, gap: 12 },
  detailText: { flex: 1, fontSize: 15, color: "#050505" },
  detailLink: { color: BLUE },
  detailSub: { fontSize: 17, fontWeight: "bold", color: "#050505", marginTop: 14, marginBottom: 2 },
  detailLabel: { fontSize: 12, color: "#65676B", marginTop: 6, marginBottom: 4 },
  followRow: { flexDirection: "row", alignItems: "center", marginTop: 6 },
  followText: { fontSize: 14, color: "#050505", fontWeight: "600" },
  followDot: { color: "#65676B", marginHorizontal: 8 },
  followHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  followBtnOn: { backgroundColor: BLUE, paddingVertical: 8, paddingHorizontal: 16, borderRadius: 7 },
  followBtnOff: { backgroundColor: "#E4E6EB", paddingVertical: 8, paddingHorizontal: 16, borderRadius: 7 },
  profileStat: { fontSize: 13, color: "#65676B", marginTop: 8 },
  bioInput: { alignSelf: "stretch", textAlign: "center", color: "#050505", fontSize: 15, marginTop: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: "#E4E6EB", ...(Platform.OS === "web" ? { outlineStyle: "none" } : {}) },
  bioText: { color: "#050505", fontSize: 15, marginTop: 10, textAlign: "center" },

  menuList: { backgroundColor: "#FFFFFF", marginTop: 8, paddingVertical: 4 },
  menuItem: { flexDirection: "row", alignItems: "center", paddingVertical: 12, paddingHorizontal: 14 },
  menuItemIcon: { width: 38, height: 38, borderRadius: 19, backgroundColor: "#E4E6EB", alignItems: "center", justifyContent: "center" },
  menuItemText: { flex: 1, marginLeft: 12, fontSize: 16, fontWeight: "600", color: "#050505" },

  // SETTINGS
  settingsCard: { backgroundColor: "#FFFFFF", padding: 14, marginTop: 8 },
  settingsHeading: { fontSize: 17, fontWeight: "bold", color: "#050505", marginBottom: 10 },
  settingsInput: { backgroundColor: "#F0F2F5", borderRadius: 9, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: "#050505", marginBottom: 10, ...(Platform.OS === "web" ? { outlineStyle: "none" } : {}) },
  primaryBtnWide: { backgroundColor: BLUE, paddingVertical: 11, borderRadius: 8, alignItems: "center" },

  // POLLS, BIRTHDAYS, TRENDING
  pollBox: { marginHorizontal: 14, marginTop: 6, marginBottom: 8 },
  pollOpt: { flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderColor: "#CED0D4", borderRadius: 10, paddingVertical: 12, paddingHorizontal: 14, marginBottom: 8, overflow: "hidden", backgroundColor: "#fff" },
  pollOptOn: { borderColor: BLUE },
  pollFill: { position: "absolute", top: 0, left: 0, bottom: 0, backgroundColor: "#E7F3FF" },
  pollText: { flex: 1, fontSize: 15, color: "#050505", fontWeight: "600" },
  pollPct: { fontSize: 14, color: "#65676B", fontWeight: "bold" },
  pollTotal: { fontSize: 12, color: "#65676B", marginTop: 2 },
  pollEdit: { backgroundColor: "#fff", marginTop: 8, padding: 14 },
  pollEditRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 10 },
  pollAdd: { color: BLUE, fontWeight: "bold", paddingVertical: 6 },
  bdayCard: { flexDirection: "row", alignItems: "center", backgroundColor: "#fff", padding: 14, marginBottom: 8, borderRadius: Platform.OS === "web" ? 8 : 0 },
  bdayEmoji: { fontSize: 38 },
  bdayBtn: { alignSelf: "flex-start", backgroundColor: BLUE, paddingVertical: 8, paddingHorizontal: 16, borderRadius: 7, marginTop: 8 },
  trendCard: { backgroundColor: "#fff", padding: 14, marginBottom: 8, borderRadius: Platform.OS === "web" ? 8 : 0 },
  trendRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
  trendChip: { flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: "#E7F3FF", borderRadius: 16, paddingVertical: 7, paddingHorizontal: 12 },
  trendChipText: { color: BLUE, fontWeight: "bold", fontSize: 14 },
  trendCount: { color: "#65676B", fontSize: 12, fontWeight: "600" },
  sugMutual: { fontSize: 12, color: "#65676B", marginTop: 2 },

  // FACEBOOK-STYLE EXTRAS
  mainRow: { flex: 1, flexDirection: "row" },
  sideCol: { width: 300, paddingHorizontal: 8, paddingTop: 8 },
  sideItem: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 9, paddingHorizontal: 8, borderRadius: 8 },
  sideText: { fontSize: 15, fontWeight: "600", color: "#050505", flexShrink: 1 },
  sideTitle: { fontSize: 16, fontWeight: "bold", color: "#65676B", paddingHorizontal: 8, paddingVertical: 8 },
  composerPill: { flex: 1, marginLeft: 10, backgroundColor: "#F0F2F5", borderRadius: 22, paddingVertical: 11, paddingHorizontal: 16 },
  composerPillText: { color: "#65676B", fontSize: 16 },
  pmHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, backgroundColor: "#fff", paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: "#E4E6EB" },
  pmTitle: { flex: 1, fontSize: 19, fontWeight: "bold", color: "#050505" },
  pmPostBtn: { backgroundColor: BLUE, paddingVertical: 8, paddingHorizontal: 18, borderRadius: 7, minWidth: 70, alignItems: "center" },
  pmUserRow: { flexDirection: "row", alignItems: "center", padding: 14, backgroundColor: "#fff" },
  pmBgBox: { minHeight: 260, alignItems: "center", justifyContent: "center", marginHorizontal: 0 },
  pmInput: { backgroundColor: "#fff", fontSize: 20, color: "#050505", minHeight: 120, paddingHorizontal: 14, paddingVertical: 8, textAlignVertical: "top", ...(Platform.OS === "web" ? { outlineStyle: "none" } : {}) },
  pmInputBg: { backgroundColor: "transparent", color: "#fff", fontSize: 30, fontWeight: "bold", textAlign: "center", width: "100%", minHeight: 200 },
  pmColors: { backgroundColor: "#fff", paddingVertical: 10, paddingHorizontal: 12 },
  pmDot: { width: 36, height: 36, borderRadius: 10, marginRight: 8, borderWidth: 2, borderColor: "#E4E6EB", alignItems: "center", justifyContent: "center" },
  pmDotOn: { borderColor: BLUE },
  pmThumbs: { backgroundColor: "#fff", paddingVertical: 10, paddingHorizontal: 12 },
  pmThumb: { width: 110, height: 110, borderRadius: 10, overflow: "hidden", marginRight: 8, backgroundColor: "#E4E6EB" },
  pmThumbAdd: { alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: "#CED0D4", backgroundColor: "#F0F2F5" },
  pmThumbX: { position: "absolute", top: 6, right: 6, width: 24, height: 24, borderRadius: 12, backgroundColor: "rgba(0,0,0,0.65)", alignItems: "center", justifyContent: "center" },
  pmAddBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: "#fff", marginTop: 8, marginHorizontal: 14, borderWidth: 1, borderColor: "#E4E6EB", borderRadius: 10, paddingHorizontal: 14, paddingVertical: 12 },
  pmAddTitle: { fontSize: 15, fontWeight: "600", color: "#050505" },
  pmAddRow: { flexDirection: "row", alignItems: "center", gap: 18 },
  feelBox: { backgroundColor: "#fff", marginTop: 8, padding: 14 },
  feelGrid: { flexDirection: "row", flexWrap: "wrap", marginBottom: 10 },
  feelItem: { width: "33.33%", alignItems: "center", paddingVertical: 12, borderRadius: 10 },
  feelItemOn: { backgroundColor: "#E7F3FF" },
  feelEmoji: { fontSize: 32 },
  feelLabel: { fontSize: 13, color: "#050505", marginTop: 4, fontWeight: "600" },
  bgPost: { minHeight: 260, alignItems: "center", justifyContent: "center", padding: 24, marginTop: 8 },
  bgPostText: { color: "#fff", fontSize: 28, fontWeight: "bold", textAlign: "center" },
  seeMore: { color: "#65676B", fontWeight: "bold", paddingHorizontal: 14, marginTop: -6, marginBottom: 10 },
  imgGrid: { width: "100%", marginTop: 4, backgroundColor: "#fff" },
  moreOverlay: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.55)", alignItems: "center", justifyContent: "center" },
  moreText: { color: "#fff", fontSize: 30, fontWeight: "bold" },
  pvInner: { flex: 1, width: "100%" },
  pvTop: { position: "absolute", top: 0, left: 0, right: 0, flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: 14, zIndex: 5 },
  pvCount: { color: "#fff", fontSize: 15, fontWeight: "600" },
  pvArrow: { position: "absolute", top: "45%", width: 46, height: 46, borderRadius: 23, backgroundColor: "rgba(0,0,0,0.5)", alignItems: "center", justifyContent: "center", zIndex: 5 },
  ptabs: { flexDirection: "row", backgroundColor: "#fff", marginTop: 8, borderBottomWidth: 1, borderBottomColor: "#E4E6EB" },
  ptab: { flex: 1, alignItems: "center", paddingVertical: 12, borderBottomWidth: 3, borderBottomColor: "transparent" },
  ptabOn: { borderBottomColor: BLUE },
  ptabText: { fontSize: 14, fontWeight: "bold", color: "#65676B" },
  photoGrid: { flexDirection: "row", flexWrap: "wrap", backgroundColor: "#fff", padding: 1 },
  photoCell: { width: "33.333%", aspectRatio: 1, padding: 1 },
  memCard: { flexDirection: "row", alignItems: "center", backgroundColor: "#fff", padding: 14, marginBottom: 8, borderRadius: Platform.OS === "web" ? 8 : 0 },
  memTitle: { fontSize: 16, fontWeight: "bold", color: "#050505" },
  memSub: { fontSize: 13, color: "#65676B", marginTop: 2 },
  sugWrap: { backgroundColor: "#fff", paddingTop: 12, paddingBottom: 14, paddingHorizontal: 12, marginBottom: 8, borderRadius: Platform.OS === "web" ? 8 : 0 },
  sugCard: { width: 140, borderWidth: 1, borderColor: "#E4E6EB", borderRadius: 12, padding: 10, marginRight: 10, alignItems: "stretch", gap: 8 },
  sugName: { fontSize: 14, fontWeight: "bold", color: "#050505", marginTop: 8, maxWidth: 120 },
  notifRowNew: { backgroundColor: "#E7F3FF", borderRadius: 8, paddingHorizontal: 6 },

  // FROM THE FACEBOOK VIDEO
  cmBackdrop: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, zIndex: 119 },
  cmCard: { position: "absolute", top: 54, right: 12, width: 200, backgroundColor: "#fff", borderRadius: 14, paddingVertical: 6, zIndex: 120, elevation: 12, shadowColor: "#000", shadowOpacity: 0.2, shadowRadius: 10, shadowOffset: { width: 0, height: 3 } },
  cmItem: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 13, paddingHorizontal: 16 },
  cmText: { fontSize: 16, fontWeight: "600", color: "#050505" },
  followInline: { color: BLUE, fontWeight: "bold", fontSize: 15, paddingHorizontal: 6 },
  layoutRow: { flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "#fff", marginTop: 8, marginHorizontal: 14, borderWidth: 1, borderColor: "#E4E6EB", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, flexWrap: "wrap" },
  layoutChip: { backgroundColor: "#F0F2F5", borderRadius: 16, paddingVertical: 6, paddingHorizontal: 14 },
  layoutChipOn: { backgroundColor: "#E7F3FF" },
  layoutChipText: { fontSize: 13, fontWeight: "700", color: "#65676B" },
  profileActions: { flexDirection: "row", gap: 8, backgroundColor: "#fff", paddingHorizontal: 14, paddingBottom: 12 },
  fgGrid: { flexDirection: "row", flexWrap: "wrap", marginTop: 10 },
  fgItem: { width: "33.333%", alignItems: "center", paddingVertical: 8 },
  fgName: { fontSize: 13, fontWeight: "600", color: "#050505", marginTop: 6, maxWidth: 100 },
  dashChips: { flexDirection: "row", gap: 8, marginVertical: 10 },
  dashGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  dashCard: { width: "48.5%", borderWidth: 1, borderColor: "#E4E6EB", borderRadius: 12, padding: 12 },
  dashLabel: { fontSize: 13, color: "#65676B", fontWeight: "600" },
  dashValue: { fontSize: 26, fontWeight: "bold", color: "#050505", marginTop: 4 },
  dashRow: { flexDirection: "row", alignItems: "center", paddingVertical: 8 },
  dashThumb: { width: 56, height: 56, borderRadius: 8, backgroundColor: "#E4E6EB" },

  pmThumbMv: { position: "absolute", bottom: 6, width: 26, height: 26, borderRadius: 13, backgroundColor: "rgba(0,0,0,0.65)", alignItems: "center", justifyContent: "center" },
  hlWrap: { backgroundColor: "#fff", paddingHorizontal: 14, paddingTop: 12, paddingBottom: 4 },
  hlName: { fontSize: 12, color: "#050505", marginTop: 5, fontWeight: "600", maxWidth: 70 },
  hlCheck: { position: "absolute", top: 6, right: 6, backgroundColor: "#fff", borderRadius: 13 },

  gifGrid: { flexDirection: "row", flexWrap: "wrap", gap: 4, marginTop: 6 },
  gifCell: { width: "32.5%", aspectRatio: 1, borderRadius: 6, overflow: "hidden", backgroundColor: "#E4E6EB" },
  hlItem: { alignItems: "center", marginRight: 14, width: 74 },
  hlCircle: { width: 66, height: 66, borderRadius: 33, overflow: "hidden", alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: "#E4E6EB" },
  hlCircleSm: { width: 44, height: 44, borderRadius: 22, backgroundColor: "#FFF4D6", alignItems: "center", justifyContent: "center" },
  hlNew: { backgroundColor: "#F0F2F5", borderStyle: "dashed", borderColor: BLUE },
  hlTitle: { fontSize: 12, color: "#050505", marginTop: 6, maxWidth: 70, fontWeight: "600" },
  hlCoverText: { color: "#fff", fontSize: 10, fontWeight: "bold", textAlign: "center", padding: 4 },

  // MESSENGER HOME
  mHeader: { height: 60, flexDirection: "row", alignItems: "center", paddingHorizontal: 8, gap: 6 },
  mTitle: { fontSize: 26, fontWeight: "800", color: "#050505", letterSpacing: -0.5 },
  mIconBtn: { width: 40, height: 40, borderRadius: 20, backgroundColor: "#E4E6EB", alignItems: "center", justifyContent: "center" },
  mSearchBar: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "#F0F2F5", borderRadius: 24, marginHorizontal: 14, marginTop: 4, marginBottom: 8, paddingHorizontal: 14 },
  mSearchInput: { flex: 1, fontSize: 16, color: "#050505", paddingVertical: 11, ...(Platform.OS === "web" ? { outlineStyle: "none" } : {}) },
  mStrip: { paddingVertical: 6, paddingHorizontal: 8 },
  mStoryItem: { alignItems: "center", width: 84, marginRight: 4 },
  mNoteBubble: { maxWidth: 80, minHeight: 38, backgroundColor: "#E4E6EB", borderRadius: 14, paddingHorizontal: 8, paddingVertical: 5, marginBottom: -8, zIndex: 2, justifyContent: "center" },
  mNoteText: { fontSize: 11, color: "#050505", textAlign: "center", lineHeight: 14 },
  mNoteSpacer: { height: 30 },
  mAddPlus: { position: "absolute", right: -2, bottom: -2, width: 24, height: 24, borderRadius: 12, backgroundColor: BLUE, borderWidth: 2, borderColor: "#fff", alignItems: "center", justifyContent: "center" },
  mStoryName: { fontSize: 12, color: "#65676B", marginTop: 6, maxWidth: 76 },
  mRing: { padding: 0, borderRadius: 34, borderWidth: 3, borderColor: "transparent", alignItems: "center", justifyContent: "center" },
  mRingOn: { borderColor: "#F7B125", padding: 2 },
  mChips: { paddingHorizontal: 10, paddingVertical: 10 },
  mChip: { backgroundColor: "#F0F2F5", borderRadius: 18, paddingVertical: 8, paddingHorizontal: 16, marginRight: 8 },
  mChipOn: { backgroundColor: "#E7F3FF" },
  mChipText: { fontSize: 14, fontWeight: "700", color: "#65676B" },
  mChipTextOn: { color: BLUE },
  mNameRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  mRowRight: { alignItems: "flex-end", gap: 6, marginLeft: 8 },
  mRowTime: { fontSize: 12, color: "#65676B" },
  mMore: { paddingLeft: 8, paddingVertical: 6 },
  mSectionTitle: { fontSize: 15, fontWeight: "bold", color: "#65676B", paddingHorizontal: 14, paddingTop: 12, paddingBottom: 4 },
  mBlock: { paddingHorizontal: 6, paddingBottom: 8 },
  mMsgBtn: { backgroundColor: BLUE, paddingVertical: 8, paddingHorizontal: 14, borderRadius: 18 },
  mProfile: { flexDirection: "row", alignItems: "center", padding: 16, borderBottomWidth: 1, borderBottomColor: "#F0F2F5" },
  mBottomBar: { flexDirection: "row", borderTopWidth: 1, borderTopColor: "#E4E6EB", backgroundColor: "#FFFFFF", paddingTop: 6, paddingBottom: 8 },
  mTabItem: { flex: 1, alignItems: "center", gap: 2 },
  mTabLabel: { fontSize: 11, color: "#65676B", fontWeight: "600" },
  mTabBadge: { position: "absolute", top: -4, right: -10, minWidth: 17, height: 17, borderRadius: 9, backgroundColor: "#E41E3F", alignItems: "center", justifyContent: "center", paddingHorizontal: 3 },

  messengerWrap: { flex: 1, width: "100%", maxWidth: 700, alignSelf: "center", backgroundColor: "#FFFFFF" },
  chatHeader: { height: 60, flexDirection: "row", alignItems: "center", paddingHorizontal: 8, borderBottomWidth: 1, borderBottomColor: "#E4E6EB", gap: 8 },
  backButton: { padding: 8 },
  messengerTitle: { fontSize: 24, fontWeight: "bold", color: "#050505" },
  chatTitle: { flex: 1, fontSize: 17, fontWeight: "bold", color: "#050505" },
  peopleStrip: { paddingVertical: 12, paddingHorizontal: 8, borderBottomWidth: 1, borderBottomColor: "#F0F2F5" },
  peopleItem: { alignItems: "center", width: 74, marginRight: 4 },
  peopleName: { fontSize: 12, color: "#050505", marginTop: 5, maxWidth: 68 },
  convoRow: { flexDirection: "row", alignItems: "center", paddingVertical: 10, paddingHorizontal: 14 },
  convoInfo: { flex: 1, marginLeft: 12 },
  convoName: { fontSize: 16, color: "#050505" },
  convoLast: { fontSize: 13, color: "#65676B", marginTop: 3 },
  convoUnread: { fontWeight: "bold", color: "#050505" },
  unreadDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: BLUE, marginLeft: 8 },
  chatScroll: { flex: 1, backgroundColor: "#FFFFFF" },
  chatContent: { padding: 12, flexGrow: 1 },
  chatEmpty: { alignItems: "center", paddingVertical: 40 },
  chatEmptyName: { fontSize: 20, fontWeight: "bold", color: "#050505", marginTop: 10 },
  bubbleRow: { flexDirection: "row", marginBottom: 6 },
  bubbleRowMine: { justifyContent: "flex-end" },
  bubble: { maxWidth: "78%", paddingVertical: 8, paddingHorizontal: 13, borderRadius: 18 },
  bubbleMine: { backgroundColor: BLUE, borderBottomRightRadius: 4 },
  bubbleTheirs: { backgroundColor: "#E4E6EB", borderBottomLeftRadius: 4 },
  richLink: { color: BLUE, fontWeight: "600" },
  postSharedTag: { fontWeight: "normal", color: "#65676B", fontSize: 14 },
  postMenu: { marginHorizontal: 14, marginTop: 8, backgroundColor: "#F0F2F5", borderRadius: 10, overflow: "hidden" },
  pmRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 12, paddingHorizontal: 14 },
  pmText: { fontSize: 14, fontWeight: "600", color: "#050505" },
  postEditBox: { paddingHorizontal: 14, paddingVertical: 10 },
  postEditInput: { backgroundColor: "#F0F2F5", borderRadius: 10, padding: 12, fontSize: 16, color: "#050505", minHeight: 70, ...(Platform.OS === "web" ? { outlineStyle: "none" } : {}) },
  postEditBtns: { flexDirection: "row", gap: 8, marginTop: 10, justifyContent: "flex-end" },
  embed: { marginHorizontal: 14, marginTop: 6, marginBottom: 8, borderWidth: 1, borderColor: "#E4E6EB", borderRadius: 12, overflow: "hidden" },
  embedHead: { flexDirection: "row", alignItems: "center", padding: 10 },
  embedText: { color: "#050505", fontSize: 15, lineHeight: 21, paddingHorizontal: 12, paddingBottom: 10 },
  embedMissing: { color: "#65676B", fontSize: 13, padding: 14, fontStyle: "italic" },
  commentLikeBadge: { alignSelf: "flex-start", marginTop: 4, backgroundColor: "#fff", borderRadius: 10, paddingHorizontal: 6, paddingVertical: 1 },
  commentLikeBadgeText: { fontSize: 12, color: "#65676B" },
  commentActions: { flexDirection: "row", alignItems: "center", gap: 14, marginTop: 3, marginLeft: 12 },
  commentAct: { fontSize: 12, fontWeight: "bold", color: "#65676B" },
  replyBar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", backgroundColor: "#F0F2F5", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, marginBottom: 6 },
  replyBarText: { fontSize: 12, color: "#65676B" },
  mentionBox: { backgroundColor: "#fff", borderWidth: 1, borderColor: "#E4E6EB", borderRadius: 10, marginTop: 6, overflow: "hidden" },
  mentionRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8, paddingHorizontal: 10 },
  mentionText: { fontSize: 14, color: "#050505" },
  privacyChip: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: "#E4E6EB", borderRadius: 14, paddingHorizontal: 10, paddingVertical: 6, marginRight: 8 },
  privacyText: { fontSize: 12, fontWeight: "600", color: "#65676B" },
  tabBadge: { position: "absolute", top: 4, right: "28%", minWidth: 17, height: 17, borderRadius: 9, backgroundColor: "#E41E3F", alignItems: "center", justifyContent: "center", paddingHorizontal: 3 },
  menuCount: { fontSize: 14, color: "#65676B", fontWeight: "600" },
  srOverlay: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "#F0F2F5", zIndex: 150 },
  srHeader: { flexDirection: "row", alignItems: "center", gap: 10, backgroundColor: "#fff", paddingHorizontal: 12, paddingVertical: 10 },
  srInput: { flex: 1, backgroundColor: "#F0F2F5", borderRadius: 20, paddingHorizontal: 14, paddingVertical: 9, fontSize: 15, color: "#050505", ...(Platform.OS === "web" ? { outlineStyle: "none" } : {}) },
  srTabs: { flexDirection: "row", backgroundColor: "#fff", borderBottomWidth: 1, borderBottomColor: "#E4E6EB" },
  srTab: { flex: 1, alignItems: "center", paddingVertical: 12, borderBottomWidth: 3, borderBottomColor: "transparent" },
  srTabOn: { borderBottomColor: BLUE },
  srTabText: { fontWeight: "bold", color: "#65676B" },
  hdrCall: { padding: 8 },

  // CALL SCREEN
  callOverlay: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "#111", zIndex: 300, alignItems: "center", justifyContent: "center" },
  callCenter: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10 },
  callTopCenter: { position: "absolute", top: 70, left: 0, right: 0, alignItems: "center", gap: 8 },
  callName: { color: "#fff", fontSize: 26, fontWeight: "bold", marginTop: 6 },
  callSub: { color: "#E4E6EB", fontSize: 16 },
  callRemote: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0 },
  callDim: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.38)" },
  callTopInfo: { position: "absolute", top: 24, left: 20, right: 140, zIndex: 6 },
  callLocal: { position: "absolute", top: 20, right: 16, width: 110, height: 160, borderRadius: 14, overflow: "hidden", borderWidth: 2, borderColor: "#fff" },
  callBtns: { position: "absolute", left: 0, right: 0, bottom: 34, flexDirection: "row", gap: 12, alignItems: "center", justifyContent: "center", zIndex: 10 },
  soundBtn: { position: "absolute", top: 120, alignSelf: "center", zIndex: 12, flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "#fff", paddingVertical: 10, paddingHorizontal: 16, borderRadius: 22 },
  soundBtnText: { color: "#111", fontWeight: "bold", fontSize: 14 },
  callBtn: { width: 56, height: 56, borderRadius: 28, backgroundColor: "rgba(255,255,255,0.2)", alignItems: "center", justifyContent: "center" },
  callBtnOn: { backgroundColor: "#FFFFFF" },

  reelsWrap: { flex: 1, backgroundColor: "#000", zIndex: 77 },
  reelEmpty: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 30 },
  reelEmptyText: { color: "#fff", fontSize: 15, textAlign: "center" },
  reelBottom: { position: "absolute", left: 14, right: 90, bottom: 24 },
  reelUser: { flexDirection: "row", alignItems: "center", gap: 10 },
  reelName: { color: "#fff", fontWeight: "bold", fontSize: 16 },
  reelFollow: { alignSelf: "flex-start", marginTop: 10, backgroundColor: BLUE, paddingVertical: 6, paddingHorizontal: 16, borderRadius: 7 },
  reelFollowText: { color: "#fff", fontWeight: "bold", fontSize: 13 },
  reelCaption: { color: "#fff", fontSize: 14, marginTop: 10, lineHeight: 20 },
  reelSide: { position: "absolute", right: 10, bottom: 40, alignItems: "center", gap: 18 },
  reelBtn: { alignItems: "center", gap: 2 },
  reelBtnText: { color: "#fff", fontSize: 12, fontWeight: "600" },
  grpIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: BLUE, alignItems: "center", justifyContent: "center" },
  grpIconBig: { width: 52, height: 52, borderRadius: 26, backgroundColor: BLUE, alignItems: "center", justifyContent: "center" },
  grpName: { fontSize: 12, fontWeight: "700", color: "#65676B", marginBottom: 3 },
  moreMsg: { padding: 6, alignSelf: "center" },
  bubbleDeleted: { borderWidth: 1, borderColor: "#CED0D4", borderRadius: 18, paddingVertical: 8, paddingHorizontal: 13 },
  bubbleDeletedText: { color: "#65676B", fontSize: 14, fontStyle: "italic" },
  reactBadge: { position: "absolute", bottom: -14, backgroundColor: "#FFFFFF", borderRadius: 12, paddingHorizontal: 6, paddingVertical: 1, borderWidth: 1, borderColor: "#E4E6EB", shadowColor: "#000", shadowOpacity: 0.1, shadowRadius: 2, shadowOffset: { width: 0, height: 1 } },
  reactBadgeText: { fontSize: 13, color: "#050505" },
  editBar: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: "#E7F3FF", borderTopWidth: 1, borderTopColor: "#D0E4FF" },
  editBarText: { flex: 1, color: "#050505", fontSize: 13 },
  mmOverlay: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center", zIndex: 50 },
  mmBackdrop: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.45)" },
  mmCard: { width: "86%", maxWidth: 360, backgroundColor: "#FFFFFF", borderRadius: 16, paddingVertical: 10, overflow: "hidden" },
  mmReacts: { flexDirection: "row", justifyContent: "space-around", paddingHorizontal: 6, paddingBottom: 8, borderBottomWidth: 1, borderBottomColor: "#E4E6EB" },
  mmEmoji: { padding: 6, borderRadius: 22 },
  mmEmojiOn: { backgroundColor: "#E7F3FF" },
  mmRow: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 13, paddingHorizontal: 18 },
  mmRowText: { flex: 1, fontSize: 16, fontWeight: "600", color: "#050505" },
  mmHint: { fontSize: 12, color: "#65676B" },
  verifiedMark: { color: BLUE, fontSize: 15, fontWeight: "bold" },
  seenText: { alignSelf: "flex-end", fontSize: 11, color: "#65676B", marginRight: 6, marginTop: -2, marginBottom: 6 },
  typingRow: { paddingVertical: 4, paddingHorizontal: 6 },
  typingText: { fontSize: 13, color: "#65676B", fontStyle: "italic" },
  quoteBox: { borderLeftWidth: 3, borderLeftColor: "#8A8D91", backgroundColor: "rgba(0,0,0,0.07)", borderRadius: 6, paddingVertical: 4, paddingHorizontal: 8, marginBottom: 6 },
  quoteBoxMine: { borderLeftColor: "#D6E6FF", backgroundColor: "rgba(255,255,255,0.18)" },
  quoteName: { fontSize: 12, fontWeight: "bold", color: "#65676B" },
  quoteText: { fontSize: 13, color: "#050505" },
  fwdText: { fontSize: 11, color: "#65676B", fontStyle: "italic", marginBottom: 3 },
  bubbleSticker: { backgroundColor: "transparent" },
  stickerText: { fontSize: 64, lineHeight: 76 },
  fileCard: { flexDirection: "row", alignItems: "center", gap: 10, minWidth: 180 },
  fileSub: { fontSize: 12, color: "#65676B", marginTop: 2 },
  chatSearchBar: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: "#F0F2F5" },
  chatSearchInput: { flex: 1, fontSize: 15, color: "#050505", paddingVertical: 6, ...(Platform.OS === "web" ? { outlineStyle: "none" } : {}) },
  panelWrap: { borderTopWidth: 1, borderTopColor: "#E4E6EB", backgroundColor: "#FFFFFF" },
  panelTabs: { flexDirection: "row", borderBottomWidth: 1, borderBottomColor: "#E4E6EB" },
  panelTab: { flex: 1, alignItems: "center", paddingVertical: 9, borderBottomWidth: 2, borderBottomColor: "transparent" },
  panelTabOn: { borderBottomColor: BLUE },
  panelTabText: { fontSize: 13, fontWeight: "bold", color: "#65676B" },
  emojiPanelInner: { flexDirection: "row", flexWrap: "wrap", padding: 8 },
  stickerBtn: { padding: 8 },
  stickerPick: { fontSize: 44 },
  moreRowPanel: { flexDirection: "row", gap: 28, padding: 18 },
  moreItem: { alignItems: "center", gap: 6 },
  moreItemText: { fontSize: 13, color: "#050505", fontWeight: "600" },
  fwdTitle: { fontSize: 17, fontWeight: "bold", color: "#050505", paddingHorizontal: 18, paddingVertical: 10 },
  chatImage: { width: 220, height: 260, borderRadius: 12, backgroundColor: "#E4E6EB" },
  chatVideo: { width: 220, height: 260, borderRadius: 12, backgroundColor: "#000" },
  voiceRow: { flexDirection: "row", alignItems: "center", gap: 8, width: 200 },
  voicePlay: { width: 32, height: 32, borderRadius: 16, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" },
  voiceTrack: { flex: 1, height: 4, borderRadius: 2, backgroundColor: "rgba(0,0,0,0.2)", overflow: "hidden" },
  voiceFill: { height: 4 },
  voiceTime: { fontSize: 12, color: "#65676B", width: 36 },
  recBox: { flex: 1, flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: "#F0F2F5", borderRadius: 22, paddingHorizontal: 16, paddingVertical: 12 },
  recDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: "#E41E3F" },
  recText: { color: "#050505", fontSize: 15 },
  chatStatus: { fontSize: 12, color: "#65676B", marginTop: 1 },
  chatStatusOn: { color: "#31A24C", fontWeight: "600" },
  chatInputWrap: { flex: 1, flexDirection: "row", alignItems: "center", backgroundColor: "#F0F2F5", borderRadius: 22, paddingHorizontal: 14, gap: 8 },
  chatInputInner: { flex: 1, paddingVertical: 10, fontSize: 15, color: "#050505", ...(Platform.OS === "web" ? { outlineStyle: "none" } : {}) },
  emojiPanel: { flexDirection: "row", flexWrap: "wrap", padding: 8, borderTopWidth: 1, borderTopColor: "#E4E6EB", backgroundColor: "#FFFFFF" },
  emojiBtn: { padding: 6 },
  emojiText: { fontSize: 26 },
  bubbleText: { fontSize: 15, color: "#050505" },
  bubbleTextMine: { color: "#FFFFFF" },
  bubbleTime: { fontSize: 10, color: "#65676B", marginTop: 3 },
  bubbleTimeMine: { color: "#D6E6FF", textAlign: "right" },
  chatInputBar: { flexDirection: "row", alignItems: "center", padding: 8, gap: 8, borderTopWidth: 1, borderTopColor: "#E4E6EB", backgroundColor: "#FFFFFF" },
  chatInput: { flex: 1, backgroundColor: "#F0F2F5", borderRadius: 22, paddingHorizontal: 16, paddingVertical: 10, fontSize: 15, color: "#050505", ...(Platform.OS === "web" ? { outlineStyle: "none" } : {}) },
  sendButton: { padding: 6 },

  // EMPTY
  emptyFeed: { backgroundColor: "#FFFFFF", padding: 35, alignItems: "center" },
  emptyEmoji: { fontSize: 42 },
  emptyTitle: { fontSize: 19, fontWeight: "bold", color: BLUE, marginTop: 12 },
  emptyText: { fontSize: 13, color: "#65676B", textAlign: "center", marginTop: 8, lineHeight: 19 },

  // NOTICE
  feedNotice: { backgroundColor: "#E6F4EA", padding: 10, margin: 8, borderRadius: 8 },
  feedNoticeText: { color: "#050505", fontSize: 13, textAlign: "center" },
  notice: { padding: 12, borderRadius: 8, marginBottom: 15, textAlign: "center", color: "#1C1E21" },
  errorNotice: { backgroundColor: "#FCE8E6" },
  successNotice: { backgroundColor: "#E6F4EA" },

  // AUTH
  authContainer: { flex: 1, backgroundColor: "#F0F2F5" },
  authScroll: { flexGrow: 1, justifyContent: "center", alignItems: "center", padding: 20 },
  authLogo: { fontSize: 42, fontWeight: "bold", color: BLUE },
  tagline: { fontSize: 15, color: "#65676B", marginTop: 7, marginBottom: 28 },
  authCard: { width: "100%", maxWidth: 430, backgroundColor: "#FFFFFF", padding: 23, borderRadius: 15, elevation: 4 },
  authTitle: { fontSize: 25, fontWeight: "bold", color: "#1C1E21", textAlign: "center" },
  authSubtitle: { fontSize: 13, color: "#65676B", textAlign: "center", marginTop: 8, marginBottom: 22 },
  input: { backgroundColor: "#F0F2F5", padding: 14, borderRadius: 9, marginBottom: 13, fontSize: 15, color: "#1C1E21" },
  loginButton: { backgroundColor: BLUE, padding: 14, borderRadius: 9, alignItems: "center", marginTop: 5 },
  buttonText: { color: "#FFFFFF", fontSize: 16, fontWeight: "bold" },
  switchButton: { backgroundColor: "#42B72A", padding: 13, borderRadius: 9, alignItems: "center", marginTop: 17 },
  switchText: { color: "#FFFFFF", fontWeight: "bold", fontSize: 14 },
  footer: { color: "#8A8D91", fontSize: 12, marginTop: 24 },
});

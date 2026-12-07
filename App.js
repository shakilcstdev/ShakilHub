import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  StatusBar,
  ActivityIndicator,
  Alert,
  Platform,
  Image,
  KeyboardAvoidingView,
  Pressable,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import { useVideoPlayer, VideoView } from "expo-video";
import { Ionicons } from "@expo/vector-icons";
import { supabase } from "./supabase";

const BLUE = "#1877F2";
const BUCKET = "post-images";

const REACTIONS = [
  { key: "like", emoji: "👍", label: "Like", color: BLUE },
  { key: "love", emoji: "❤️", label: "Love", color: "#F33E58" },
  { key: "haha", emoji: "😆", label: "Haha", color: "#F7B125" },
  { key: "wow", emoji: "😮", label: "Wow", color: "#F7B125" },
  { key: "sad", emoji: "😢", label: "Sad", color: "#F7B125" },
  { key: "angry", emoji: "😡", label: "Angry", color: "#E9710F" },
];
const MAX_VIDEO_MB = 50;

const TABS = [
  { key: "home", icon: "home", off: "home-outline" },
  { key: "friends", icon: "people", off: "people-outline" },
  { key: "video", icon: "play-circle", off: "play-circle-outline" },
  { key: "notifications", icon: "notifications", off: "notifications-outline" },
  { key: "menu", icon: "menu", off: "menu" },
];

const AVATAR_COLORS = [
  "#1877F2",
  "#42B72A",
  "#F5A623",
  "#E41E3F",
  "#8E44AD",
  "#00A5A5",
];

// AVATAR
function Avatar({ name, size = 42 }) {
  const text = (name || "U").trim() || "U";
  const color = AVATAR_COLORS[text.charCodeAt(0) % AVATAR_COLORS.length];

  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: color,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text
        style={{ color: "#fff", fontWeight: "bold", fontSize: size * 0.42 }}
      >
        {text.charAt(0).toUpperCase()}
      </Text>
    </View>
  );
}

// Facebook-like media sizing: full width, real shape, never cropped
const MEDIA_MAX_HEIGHT = 600;

// POST IMAGE (full width like Facebook: shape between 4:5 and 1.91:1)
function PostImage({ uri }) {
  const [ratio, setRatio] = useState(1);

  useEffect(() => {
    let alive = true;

    Image.getSize(
      uri,
      (w, h) => {
        if (alive && w && h) setRatio(w / h);
      },
      () => {}
    );

    return () => {
      alive = false;
    };
  }, [uri]);

  const clamped = Math.min(1.91, Math.max(0.8, ratio));

  return (
    <Image
      source={{ uri }}
      style={[styles.postImage, { aspectRatio: clamped }]}
      resizeMode="cover"
    />
  );
}

// VIDEO PLAYER (box follows the real video shape when it can be read)
function PostVideo({ uri, style, autoSize = false }) {
  const player = useVideoPlayer(uri, (p) => {
    p.loop = false;
  });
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

    return () => {
      subs.forEach((sub) => {
        try {
          sub.remove();
        } catch (e) {}
      });
    };
  }, [player, autoSize]);

  if (!autoSize) {
    return (
      <VideoView
        player={player}
        style={style}
        nativeControls
        contentFit="contain"
      />
    );
  }

  const clamped = Math.min(1.78, Math.max(0.5, ratio));
  const height = width ? Math.min(width / clamped, MEDIA_MAX_HEIGHT) : 300;

  return (
    <View
      style={styles.videoBox}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
    >
      <VideoView
        player={player}
        style={{ width: "100%", height }}
        nativeControls
        contentFit="contain"
      />
    </View>
  );
}

export default function App() {
  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [mode, setMode] = useState("login");

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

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

  // SETTINGS
  const [newName, setNewName] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [settingsLoading, setSettingsLoading] = useState(false);

  const chatUserRef = useRef(null);
  const chatScrollRef = useRef(null);

  const me = session?.user?.id;

  const userName =
    session?.user?.user_metadata?.full_name ||
    session?.user?.email?.split("@")[0] ||
    "User";

  const showMessage = (message, type = "info") => {
    setNotice(message);
    setNoticeType(type);

    if (Platform.OS !== "web") {
      Alert.alert("ShakilHub", message);
    }
  };

  // AUTO HIDE NOTICE
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 3500);
    return () => clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    chatUserRef.current = chatUser;
  }, [chatUser]);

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

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, newSession) => {
      if (mounted) setSession(newSession);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  // LOAD DATA + REALTIME MESSAGES AFTER LOGIN
  useEffect(() => {
    if (!me) {
      setPosts([]);
      setLikes({});
      setLikeCounts({});
      setCommentCounts({});
      setProfiles([]);
      setAllMessages([]);
      setNotifications([]);
      setChatUser(null);
      setShowMessenger(false);
      return;
    }

    supabase
      .from("profiles")
      .upsert({ id: me, name: userName })
      .then(({ error }) => {
        if (error) console.log("Profile save error:", error.message);
        fetchProfiles();
      });

    fetchPosts();
    fetchMessages();

    const channel = supabase
      .channel("messages-" + me)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `receiver_id=eq.${me}`,
        },
        (payload) => {
          const message = payload.new;
          const chatOpen = chatUserRef.current?.id === message.sender_id;

          addMessage(chatOpen ? { ...message, read: true } : message);

          if (chatOpen) {
            supabase
              .from("messages")
              .update({ read: true })
              .eq("id", message.id)
              .then(() => {});
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [me]);

  // REFRESH WHEN TAB CHANGES
  useEffect(() => {
    if (!me) return;

    if (activeTab === "friends" || showMessenger) fetchProfiles();
    if (activeTab === "notifications") fetchNotifications();
  }, [activeTab, showMessenger]);

  // ---------- DERIVED DATA ----------
  const profileMap = useMemo(() => {
    const map = {};
    profiles.forEach((p) => {
      map[p.id] = p;
    });
    return map;
  }, [profiles]);

  const otherPeople = useMemo(
    () => profiles.filter((p) => p.id !== me),
    [profiles, me]
  );

  const conversations = useMemo(() => {
    const latest = {};

    allMessages.forEach((m) => {
      const other = m.sender_id === me ? m.receiver_id : m.sender_id;
      if (
        !latest[other] ||
        new Date(m.created_at) > new Date(latest[other].created_at)
      ) {
        latest[other] = m;
      }
    });

    return Object.entries(latest)
      .map(([id, last]) => ({
        id,
        last,
        user: profileMap[id] || { id, name: "ShakilHub User" },
        unread: allMessages.filter(
          (m) => m.sender_id === id && m.receiver_id === me && !m.read
        ).length,
      }))
      .sort((a, b) => new Date(b.last.created_at) - new Date(a.last.created_at));
  }, [allMessages, profileMap, me]);

  const unreadTotal = useMemo(
    () => allMessages.filter((m) => m.receiver_id === me && !m.read).length,
    [allMessages, me]
  );

  const chatMessages = useMemo(() => {
    if (!chatUser) return [];
    return allMessages
      .filter(
        (m) =>
          (m.sender_id === me && m.receiver_id === chatUser.id) ||
          (m.sender_id === chatUser.id && m.receiver_id === me)
      )
      .sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
  }, [allMessages, chatUser, me]);

  // ---------- DATA LOADERS ----------
  const fetchPosts = async () => {
    setPostsLoading(true);

    try {
      const { data: postData, error: postError } = await supabase
        .from("posts")
        .select("*")
        .order("created_at", { ascending: false });

      if (postError) throw postError;

      setPosts(postData || []);

      const { data: likeData, error: likeError } = await supabase
        .from("likes")
        .select("post_id,user_id,reaction");

      if (likeError) throw likeError;

      const myLikes = {};
      const counts = {};
      const stats = {};

      (likeData || []).forEach((item) => {
        const reaction = item.reaction || "like";

        counts[item.post_id] = (counts[item.post_id] || 0) + 1;

        if (!stats[item.post_id]) stats[item.post_id] = {};
        stats[item.post_id][reaction] =
          (stats[item.post_id][reaction] || 0) + 1;

        if (item.user_id === me) {
          myLikes[item.post_id] = reaction;
        }
      });

      setLikes(myLikes);
      setLikeCounts(counts);
      setReactionStats(stats);

      const { data: commentData, error: commentError } = await supabase
        .from("comments")
        .select("post_id");

      if (commentError) throw commentError;

      const commentTotal = {};

      (commentData || []).forEach((item) => {
        commentTotal[item.post_id] = (commentTotal[item.post_id] || 0) + 1;
      });

      setCommentCounts(commentTotal);
    } catch (error) {
      showMessage("Feed load হয়নি: " + error.message, "error");
    } finally {
      setPostsLoading(false);
    }
  };

  const fetchProfiles = async () => {
    const { data, error } = await supabase
      .from("profiles")
      .select("id,name")
      .order("name", { ascending: true });

    if (error) {
      console.log("Profiles load error:", error.message);
      return;
    }

    setProfiles(data || []);
  };

  const fetchMessages = async () => {
    const { data, error } = await supabase
      .from("messages")
      .select("*")
      .order("created_at", { ascending: true });

    if (error) {
      console.log("Messages load error:", error.message);
      return;
    }

    setAllMessages(data || []);
  };

  const fetchNotifications = async () => {
    try {
      const myPostIds = posts.filter((p) => p.user_id === me).map((p) => p.id);

      if (myPostIds.length === 0) {
        setNotifications([]);
        return;
      }

      const [commentResult, likeResult] = await Promise.all([
        supabase
          .from("comments")
          .select("*")
          .in("post_id", myPostIds)
          .neq("user_id", me)
          .order("created_at", { ascending: false })
          .limit(30),
        supabase
          .from("likes")
          .select("*")
          .in("post_id", myPostIds)
          .neq("user_id", me)
          .limit(30),
      ]);

      const items = [];

      (commentResult.data || []).forEach((c) => {
        items.push({
          id: "c" + c.id,
          type: "comment",
          name: c.user_name || "Someone",
          text: c.content,
          created_at: c.created_at,
        });
      });

      (likeResult.data || []).forEach((l, index) => {
        items.push({
          id: "l" + (l.id || index),
          type: "like",
          name: profileMap[l.user_id]?.name || "Someone",
          text: l.reaction || "like",
          created_at: l.created_at,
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

    const cleanEmail = email.trim().toLowerCase();

    if (!cleanEmail || !password.trim()) {
      showMessage("Email এবং Password দিতে হবে", "error");
      return;
    }

    if (mode === "signup" && !name.trim()) {
      showMessage("তোমার নাম লিখো", "error");
      return;
    }

    if (password.length < 6) {
      showMessage("Password কমপক্ষে 6 অক্ষরের হতে হবে", "error");
      return;
    }

    setLoading(true);

    try {
      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            data: { full_name: name.trim() },
          },
        });

        if (error) throw error;

        if (data.session) {
          showMessage("Account তৈরি হয়েছে!", "success");
        } else {
          showMessage(
            "Gmail থেকে Verification Link দিয়ে Email Verify করো।",
            "success"
          );
          setMode("login");
          setPassword("");
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });

        if (error) throw error;
      }
    } catch (error) {
      showMessage(error.message, "error");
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
      const permission =
        await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!permission.granted) {
        showMessage("Photo select করতে Gallery permission দিতে হবে", "error");
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: false,
        quality: 0.8,
      });

      if (!result.canceled && result.assets?.length) {
        setSelectedImage(result.assets[0]);
        setSelectedVideo(null);
      }
    } catch (error) {
      showMessage("ছবি নির্বাচন করা যায়নি: " + error.message, "error");
    }
  };

  const pickVideo = async () => {
    try {
      const permission =
        await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!permission.granted) {
        showMessage("Video select করতে Gallery permission দিতে হবে", "error");
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["videos"],
        allowsEditing: false,
        quality: 1,
        videoMaxDuration: 60,
      });

      if (!result.canceled && result.assets?.length) {
        const asset = result.assets[0];

        if (asset.fileSize && asset.fileSize > MAX_VIDEO_MB * 1024 * 1024) {
          showMessage(
            "Video " + MAX_VIDEO_MB + "MB এর বেশি হতে পারবে না",
            "error"
          );
          return;
        }

        setSelectedVideo(asset);
        setSelectedImage(null);
      }
    } catch (error) {
      showMessage("Video নির্বাচন করা যায়নি: " + error.message, "error");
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
      .upload(filePath, arrayBuffer, {
        contentType: mime,
        upsert: false,
      });

    if (error) throw error;

    const { data } = supabase.storage.from(BUCKET).getPublicUrl(filePath);

    return data.publicUrl;
  };

  // ---------- POSTS ----------
  const createPost = async () => {
    if (!postText.trim() && !selectedImage && !selectedVideo) {
      showMessage("কিছু লিখো অথবা ছবি/ভিডিও নির্বাচন করো", "error");
      return;
    }

    if (!me) return;

    setLoading(true);

    try {
      let imageUrl = null;
      let videoUrl = null;

      if (selectedImage) {
        imageUrl = await uploadMedia(selectedImage, "image");
      }

      if (selectedVideo) {
        videoUrl = await uploadMedia(selectedVideo, "video");
      }

      const { data, error } = await supabase
        .from("posts")
        .insert({
          user_id: me,
          user_name: userName,
          content: postText.trim(),
          image_url: imageUrl,
          video_url: videoUrl,
        })
        .select()
        .single();

      if (error) throw error;

      setPosts((previous) => [data, ...previous]);
      setPostText("");
      setSelectedImage(null);
      setSelectedVideo(null);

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
      const { error } = await supabase
        .from("posts")
        .delete()
        .eq("id", postId)
        .eq("user_id", me);

      if (error) throw error;

      setPosts((previous) => previous.filter((p) => p.id !== postId));
      showMessage("Post মুছে ফেলা হয়েছে", "success");
    } catch (error) {
      showMessage("Post মুছা যায়নি: " + error.message, "error");
    }
  };

  // REACT TO A POST (like, love, haha, wow, sad, angry)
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
      [postId]: Math.max(
        0,
        (previous[postId] || 0) + (removing ? -1 : current ? 0 : 1)
      ),
    }));

    setReactionStats((previous) => {
      const stats = { ...(previous[postId] || {}) };
      if (current) stats[current] = Math.max(0, (stats[current] || 0) - 1);
      if (!removing) stats[reaction] = (stats[reaction] || 0) + 1;
      return { ...previous, [postId]: stats };
    });

    try {
      if (current) {
        const { error } = await supabase
          .from("likes")
          .delete()
          .eq("post_id", postId)
          .eq("user_id", me);

        if (error) throw error;
      }

      if (!removing) {
        const { error } = await supabase.from("likes").insert({
          post_id: postId,
          user_id: me,
          reaction,
        });

        if (error) throw error;
      }
    } catch (error) {
      showMessage("Reaction দেওয়া যায়নি: " + error.message, "error");
      fetchPosts();
    }
  };

  // QUICK TAP ON LIKE BUTTON
  const toggleLike = (postId) => reactToPost(postId, likes[postId] || "like");

  const loadComments = async (postId) => {
    try {
      const { data, error } = await supabase
        .from("comments")
        .select("*")
        .eq("post_id", postId)
        .order("created_at", { ascending: true });

      if (error) throw error;

      setComments((previous) => ({
        ...previous,
        [postId]: data || [],
      }));
    } catch (error) {
      showMessage("Comment load হয়নি: " + error.message, "error");
    }
  };

  const toggleComments = async (postId) => {
    const isOpen = !!expandedComments[postId];

    setExpandedComments((previous) => ({
      ...previous,
      [postId]: !isOpen,
    }));

    if (!isOpen) {
      await loadComments(postId);
    }
  };

  const addComment = async (postId) => {
    const content = commentInputs[postId]?.trim();

    if (!content) {
      showMessage("Comment লিখো", "error");
      return;
    }

    setCommentLoading((previous) => ({
      ...previous,
      [postId]: true,
    }));

    try {
      const { error } = await supabase.from("comments").insert({
        post_id: postId,
        user_id: me,
        user_name: userName,
        content,
      });

      if (error) throw error;

      setCommentInputs((previous) => ({
        ...previous,
        [postId]: "",
      }));

      await loadComments(postId);

      setCommentCounts((previous) => ({
        ...previous,
        [postId]: (previous[postId] || 0) + 1,
      }));
    } catch (error) {
      showMessage("Comment করা যায়নি: " + error.message, "error");
    } finally {
      setCommentLoading((previous) => ({
        ...previous,
        [postId]: false,
      }));
    }
  };

  // ---------- MESSENGER ----------
  const addMessage = (message) => {
    setAllMessages((previous) =>
      previous.some((m) => m.id === message.id)
        ? previous
        : [...previous, message]
    );
  };

  const markRead = (otherId) => {
    const hasUnread = allMessages.some(
      (m) => m.sender_id === otherId && m.receiver_id === me && !m.read
    );

    if (!hasUnread) return;

    setAllMessages((previous) =>
      previous.map((m) =>
        m.sender_id === otherId && m.receiver_id === me
          ? { ...m, read: true }
          : m
      )
    );

    supabase
      .from("messages")
      .update({ read: true })
      .eq("sender_id", otherId)
      .eq("receiver_id", me)
      .eq("read", false)
      .then(() => {});
  };

  const openChat = (user) => {
    setChatUser(user);
    setShowMessenger(true);
    markRead(user.id);
  };

  const sendMessage = async () => {
    const content = chatInput.trim();

    if (!content || !chatUser || !me) return;

    setChatInput("");

    const { data, error } = await supabase
      .from("messages")
      .insert({
        sender_id: me,
        receiver_id: chatUser.id,
        content,
        read: false,
      })
      .select()
      .single();

    if (error) {
      setChatInput(content);
      showMessage("Message পাঠানো যায়নি: " + error.message, "error");
      return;
    }

    addMessage(data);
  };

  // ---------- SETTINGS ----------
  const saveName = async () => {
    const clean = newName.trim();

    if (!clean) {
      showMessage("নতুন নাম লিখো", "error");
      return;
    }

    setSettingsLoading(true);

    try {
      const { error } = await supabase.auth.updateUser({
        data: { full_name: clean },
      });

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
    if (newPassword.length < 6) {
      showMessage("Password কমপক্ষে 6 অক্ষরের হতে হবে", "error");
      return;
    }

    if (newPassword !== confirmPassword) {
      showMessage("দুটি Password মিলছে না", "error");
      return;
    }

    setSettingsLoading(true);

    try {
      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      });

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
    new Date(date).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });

  const noticeBar = notice ? (
    <TouchableOpacity
      onPress={() => setNotice("")}
      style={[styles.feedNotice, noticeType === "error" && styles.errorNotice]}
    >
      <Text style={styles.feedNoticeText}>{notice}</Text>
    </TouchableOpacity>
  ) : null;

  // ---------- POST CARD ----------
  const renderPost = (post) => {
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

    return (
      <View key={post.id} style={styles.postCard}>
        <View style={styles.postHeader}>
          <Avatar name={post.user_name} />

          <View style={styles.postUserInfo}>
            <Text style={styles.postUserName}>
              {post.user_name || "ShakilHub User"}
            </Text>
            <View style={styles.postMetaRow}>
              <Text style={styles.postTime}>
                {formatDate(post.created_at)} ·{" "}
              </Text>
              <Ionicons name="earth" size={12} color="#65676B" />
            </View>
          </View>

          {mine ? (
            <TouchableOpacity
              style={styles.moreButton}
              onPress={() =>
                setMenuPostId(menuPostId === post.id ? null : post.id)
              }
            >
              <Ionicons name="ellipsis-horizontal" size={22} color="#65676B" />
            </TouchableOpacity>
          ) : null}
        </View>

        {menuPostId === post.id ? (
          <TouchableOpacity
            style={styles.menuRow}
            onPress={() => deletePost(post.id)}
          >
            <Ionicons name="trash-outline" size={20} color="#E41E3F" />
            <Text style={styles.menuRowText}>Delete post</Text>
          </TouchableOpacity>
        ) : null}

        {post.content ? (
          <Text style={styles.postContent}>{post.content}</Text>
        ) : null}

        {post.image_url ? (
          <PostImage uri={post.image_url} />
        ) : null}

        {post.video_url ? (
          <PostVideo
            uri={post.video_url}
            style={styles.postVideo}
            autoSize
          />
        ) : null}

        <View style={styles.fbActionBar}>
          <View style={styles.fbActionLeft}>
            <View style={styles.likeWrap}>
              {pickerPostId === post.id ? (
                <Pressable
                  style={styles.reactionPicker}
                  onHoverOut={() => setPickerPostId(null)}
                >
                  {REACTIONS.map((r) => (
                    <TouchableOpacity
                      key={r.key}
                      style={styles.reactionOption}
                      onPress={() => reactToPost(post.id, r.key)}
                    >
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
                  <Ionicons
                    name="thumbs-up-outline"
                    size={22}
                    color="#65676B"
                  />
                )}
                <Text
                  style={[
                    styles.fbCount,
                    myReaction && { color: myReaction.color },
                  ]}
                >
                  {myReaction ? myReaction.label : "Like"}
                </Text>
              </Pressable>
            </View>

            <TouchableOpacity
              style={styles.fbAction}
              onPress={() => toggleComments(post.id)}
            >
              <Ionicons name="chatbubble-outline" size={21} color="#65676B" />
              <Text style={styles.fbCount}>
                {commentTotal > 0 ? commentTotal : "Comment"}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.fbAction}
              onPress={() => showMessage("Share feature শীঘ্রই আসছে!")}
            >
              <Ionicons name="arrow-redo-outline" size={22} color="#65676B" />
              <Text style={styles.fbCount}>Share</Text>
            </TouchableOpacity>
          </View>

          {likeTotal > 0 ? (
            <View style={styles.reactionSummary}>
              <View style={styles.reactionIcons}>
                {(topReactions.length ? topReactions : [REACTIONS[0]]).map(
                  (r, index) => (
                    <View
                      key={r.key}
                      style={[
                        styles.reactionIconCircle,
                        { marginLeft: index === 0 ? 0 : -6, zIndex: 3 - index },
                      ]}
                    >
                      <Text style={styles.reactionIconText}>{r.emoji}</Text>
                    </View>
                  )
                )}
              </View>
              <Text style={styles.fbCount}>{likeTotal}</Text>
            </View>
          ) : null}
        </View>

        {expandedComments[post.id] ? (
          <View style={styles.commentsBox}>
            {(comments[post.id] || []).map((comment) => (
              <View key={comment.id} style={styles.commentRow}>
                <Avatar name={comment.user_name} size={32} />
                <View style={styles.commentBubbleWrap}>
                  <View style={styles.commentItem}>
                    <Text style={styles.commentUser}>{comment.user_name}</Text>
                    <Text style={styles.commentContent}>{comment.content}</Text>
                  </View>
                  <Text style={styles.commentDate}>
                    {formatDate(comment.created_at)}
                  </Text>
                </View>
              </View>
            ))}

            {(comments[post.id] || []).length === 0 ? (
              <Text style={styles.noComments}>
                এখনো কোনো Comment নেই। প্রথম Comment টি তুমি করো!
              </Text>
            ) : null}

            <View style={styles.commentInputRow}>
              <Avatar name={userName} size={32} />
              <TextInput
                style={styles.commentInput}
                placeholder="Write a comment..."
                placeholderTextColor="#65676B"
                value={commentInputs[post.id] || ""}
                onChangeText={(value) =>
                  setCommentInputs((previous) => ({
                    ...previous,
                    [post.id]: value,
                  }))
                }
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

  // ---------- LOADING ----------
  if (authLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={BLUE} />
        <Text style={styles.loadingText}>ShakilHub Loading...</Text>
      </View>
    );
  }

  // ---------- LOGIN SCREEN ----------
  if (!session) {
    return (
      <View style={styles.authContainer}>
        <StatusBar barStyle="dark-content" />

        <ScrollView
          contentContainerStyle={styles.authScroll}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={styles.authLogo}>
            Shakil<Text style={styles.logoHub}>Hub</Text>
          </Text>

          <Text style={styles.tagline}>Connect, Share & Grow 🌎</Text>

          <View style={styles.authCard}>
            <Text style={styles.authTitle}>
              {mode === "login" ? "Welcome Back!" : "Create Account"}
            </Text>

            <Text style={styles.authSubtitle}>
              {mode === "login"
                ? "Login to your ShakilHub account"
                : "Join the ShakilHub community"}
            </Text>

            {notice ? (
              <Text
                style={[
                  styles.notice,
                  noticeType === "error"
                    ? styles.errorNotice
                    : styles.successNotice,
                ]}
              >
                {notice}
              </Text>
            ) : null}

            {mode === "signup" && (
              <TextInput
                style={styles.input}
                placeholder="Full Name"
                value={name}
                onChangeText={setName}
                autoCapitalize="words"
              />
            )}

            <TextInput
              style={styles.input}
              placeholder="Email Address"
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              autoCorrect={false}
            />

            <TextInput
              style={styles.input}
              placeholder="Password"
              value={password}
              onChangeText={setPassword}
              secureTextEntry
            />

            <TouchableOpacity
              style={styles.loginButton}
              onPress={handleAuth}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.buttonText}>
                  {mode === "login" ? "Login" : "Sign Up"}
                </Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.switchButton}
              onPress={() => {
                setNotice("");
                setMode(mode === "login" ? "signup" : "login");
              }}
            >
              <Text style={styles.switchText}>
                {mode === "login"
                  ? "Create New Account"
                  : "Already have an account? Login"}
              </Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.footer}>ShakilHub © 2026</Text>
        </ScrollView>
      </View>
    );
  }

  // ---------- MESSENGER: CHAT ROOM ----------
  if (showMessenger && chatUser) {
    return (
      <KeyboardAvoidingView
        style={styles.app}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <StatusBar barStyle="dark-content" />

        <View style={styles.messengerWrap}>
          <View style={styles.chatHeader}>
            <TouchableOpacity
              style={styles.backButton}
              onPress={() => setChatUser(null)}
            >
              <Ionicons name="arrow-back" size={24} color={BLUE} />
            </TouchableOpacity>
            <Avatar name={chatUser.name} size={38} />
            <Text style={styles.chatTitle} numberOfLines={1}>
              {chatUser.name}
            </Text>
          </View>

          {noticeBar}

          <ScrollView
            ref={chatScrollRef}
            style={styles.chatScroll}
            contentContainerStyle={styles.chatContent}
            onContentSizeChange={() =>
              chatScrollRef.current?.scrollToEnd({ animated: false })
            }
          >
            {chatMessages.length === 0 ? (
              <View style={styles.chatEmpty}>
                <Avatar name={chatUser.name} size={72} />
                <Text style={styles.chatEmptyName}>{chatUser.name}</Text>
                <Text style={styles.emptyText}>
                  একটি মেসেজ পাঠিয়ে কথা শুরু করো।
                </Text>
              </View>
            ) : null}

            {chatMessages.map((m) => {
              const mine = m.sender_id === me;

              return (
                <View
                  key={m.id}
                  style={[styles.bubbleRow, mine && styles.bubbleRowMine]}
                >
                  <View
                    style={[
                      styles.bubble,
                      mine ? styles.bubbleMine : styles.bubbleTheirs,
                    ]}
                  >
                    <Text
                      style={[styles.bubbleText, mine && styles.bubbleTextMine]}
                    >
                      {m.content}
                    </Text>
                    <Text
                      style={[styles.bubbleTime, mine && styles.bubbleTimeMine]}
                    >
                      {formatClock(m.created_at)}
                    </Text>
                  </View>
                </View>
              );
            })}
          </ScrollView>

          <View style={styles.chatInputBar}>
            <TextInput
              style={styles.chatInput}
              placeholder="Aa"
              placeholderTextColor="#65676B"
              value={chatInput}
              onChangeText={setChatInput}
              onSubmitEditing={sendMessage}
              returnKeyType="send"
            />
            <TouchableOpacity style={styles.sendButton} onPress={sendMessage}>
              <Ionicons name="send" size={24} color={BLUE} />
            </TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    );
  }

  // ---------- MESSENGER: CHAT LIST ----------
  if (showMessenger) {
    return (
      <View style={styles.app}>
        <StatusBar barStyle="dark-content" />

        <View style={styles.messengerWrap}>
          <View style={styles.chatHeader}>
            <TouchableOpacity
              style={styles.backButton}
              onPress={() => setShowMessenger(false)}
            >
              <Ionicons name="arrow-back" size={24} color={BLUE} />
            </TouchableOpacity>
            <Text style={styles.messengerTitle}>Messenger</Text>
          </View>

          {noticeBar}

          <ScrollView>
            {otherPeople.length > 0 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                style={styles.peopleStrip}
              >
                {otherPeople.map((p) => (
                  <TouchableOpacity
                    key={p.id}
                    style={styles.peopleItem}
                    onPress={() => openChat(p)}
                  >
                    <Avatar name={p.name} size={56} />
                    <Text style={styles.peopleName} numberOfLines={1}>
                      {p.name}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            ) : null}

            {conversations.length === 0 ? (
              <View style={styles.emptyFeed}>
                <Ionicons name="chatbubbles-outline" size={48} color={BLUE} />
                <Text style={styles.emptyTitle}>No messages yet</Text>
                <Text style={styles.emptyText}>
                  {otherPeople.length > 0
                    ? "উপরের কারো ছবিতে চাপ দিয়ে চ্যাট শুরু করো।"
                    : "এখনো কেউ নেই। বন্ধুদের ShakilHub এ Sign Up করতে বলো।"}
                </Text>
              </View>
            ) : (
              conversations.map((c) => (
                <TouchableOpacity
                  key={c.id}
                  style={styles.convoRow}
                  onPress={() => openChat(c.user)}
                >
                  <Avatar name={c.user.name} size={52} />
                  <View style={styles.convoInfo}>
                    <Text
                      style={[
                        styles.convoName,
                        c.unread > 0 && styles.convoUnread,
                      ]}
                      numberOfLines={1}
                    >
                      {c.user.name}
                    </Text>
                    <Text
                      style={[
                        styles.convoLast,
                        c.unread > 0 && styles.convoUnread,
                      ]}
                      numberOfLines={1}
                    >
                      {c.last.sender_id === me ? "You: " : ""}
                      {c.last.content} · {formatDate(c.last.created_at)}
                    </Text>
                  </View>
                  {c.unread > 0 ? <View style={styles.unreadDot} /> : null}
                </TouchableOpacity>
              ))
            )}
          </ScrollView>
        </View>
      </View>
    );
  }

  // ---------- MAIN APP ----------
  const myPosts = posts.filter((p) => p.user_id === me);
  const videoPosts = posts.filter((p) => !!p.video_url);

  return (
    <View style={styles.app}>
      <StatusBar barStyle="dark-content" />

      {/* HEADER */}
      <View style={styles.header}>
        <Text style={styles.headerLogo}>
          Shakil<Text style={styles.logoHub}>Hub</Text>
        </Text>

        <View style={styles.headerActions}>
          <TouchableOpacity
            style={styles.headerIcon}
            onPress={() => showMessage("Search feature শীঘ্রই আসছে!")}
          >
            <Ionicons name="search" size={20} color="#050505" />
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.headerIcon}
            onPress={() => {
              setChatUser(null);
              setShowMessenger(true);
            }}
          >
            <Ionicons name="chatbubble-ellipses" size={20} color="#050505" />
            {unreadTotal > 0 ? (
              <View style={styles.badge}>
                <Text style={styles.badgeText}>
                  {unreadTotal > 9 ? "9+" : unreadTotal}
                </Text>
              </View>
            ) : null}
          </TouchableOpacity>
        </View>
      </View>

      {/* TOP TAB BAR */}
      <View style={styles.tabBar}>
        {TABS.map((tab) => {
          const active = activeTab === tab.key;

          return (
            <TouchableOpacity
              key={tab.key}
              style={[styles.tabItem, active && styles.tabItemActive]}
              onPress={() => setActiveTab(tab.key)}
            >
              <Ionicons
                name={active ? tab.icon : tab.off}
                size={26}
                color={active ? BLUE : "#65676B"}
              />
            </TouchableOpacity>
          );
        })}
      </View>

      <ScrollView
        style={styles.feedScroll}
        contentContainerStyle={styles.feedContent}
      >
        {noticeBar}

        {/* HOME */}
        {activeTab === "home" ? (
          <>
            <View style={styles.composer}>
              <View style={styles.composerTop}>
                <Avatar name={userName} />
                <TextInput
                  style={styles.postInput}
                  placeholder={`What's on your mind, ${userName}?`}
                  placeholderTextColor="#65676B"
                  value={postText}
                  onChangeText={setPostText}
                  multiline
                />
              </View>

              {selectedImage ? (
                <View style={styles.previewBox}>
                  <Image
                    source={{ uri: selectedImage.uri }}
                    style={styles.previewImage}
                  />
                  <TouchableOpacity
                    style={styles.removeImage}
                    onPress={() => setSelectedImage(null)}
                  >
                    <Ionicons name="close" size={18} color="#fff" />
                  </TouchableOpacity>
                </View>
              ) : null}

              {selectedVideo ? (
                <View style={styles.previewBox}>
                  <PostVideo
                    uri={selectedVideo.uri}
                    style={styles.previewVideo}
                  />
                  <TouchableOpacity
                    style={styles.removeImage}
                    onPress={() => setSelectedVideo(null)}
                  >
                    <Ionicons name="close" size={18} color="#fff" />
                  </TouchableOpacity>
                </View>
              ) : null}

              <View style={styles.composerDivider} />

              <View style={styles.composerActions}>
                <TouchableOpacity
                  style={styles.composerAction}
                  onPress={pickImage}
                >
                  <Ionicons name="images" size={22} color="#45BD62" />
                  <Text style={styles.composerActionText}>Photo</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.composerAction}
                  onPress={pickVideo}
                >
                  <Ionicons name="videocam" size={22} color="#F3425F" />
                  <Text style={styles.composerActionText}>Video</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.postButton}
                  onPress={createPost}
                  disabled={loading}
                >
                  {loading ? (
                    <ActivityIndicator color="#fff" size="small" />
                  ) : (
                    <Text style={styles.postButtonText}>Post</Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>

            {/* STORIES */}
            <View style={styles.storySection}>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <TouchableOpacity
                  style={styles.storyItem}
                  onPress={() => showMessage("Story feature শীঘ্রই আসছে!")}
                >
                  <View style={styles.storyAdd}>
                    <Ionicons name="add" size={30} color={BLUE} />
                  </View>
                  <Text style={styles.storyName}>Create story</Text>
                </TouchableOpacity>

                {otherPeople.slice(0, 8).map((p) => (
                  <TouchableOpacity
                    key={p.id}
                    style={styles.storyItem}
                    onPress={() => showMessage("Story feature শীঘ্রই আসছে!")}
                  >
                    <View style={styles.storyRing}>
                      <Avatar name={p.name} size={52} />
                    </View>
                    <Text style={styles.storyName} numberOfLines={1}>
                      {p.name}
                    </Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>

            {postsLoading ? (
              <View style={styles.center}>
                <ActivityIndicator size="large" color={BLUE} />
                <Text style={styles.loadingText}>Loading Posts...</Text>
              </View>
            ) : posts.length === 0 ? (
              <View style={styles.emptyFeed}>
                <Text style={styles.emptyEmoji}>🌎</Text>
                <Text style={styles.emptyTitle}>Welcome to ShakilHub!</Text>
                <Text style={styles.emptyText}>
                  এখনো কোনো Post নেই। প্রথম Post টি তুমি করো!
                </Text>
              </View>
            ) : (
              posts.map(renderPost)
            )}
          </>
        ) : null}

        {/* FRIENDS */}
        {activeTab === "friends" ? (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>People you may know</Text>

            {otherPeople.length === 0 ? (
              <Text style={styles.emptyText}>
                এখনো কেউ নেই। বন্ধুদের ShakilHub এ Sign Up করতে বলো।
              </Text>
            ) : (
              otherPeople.map((p) => (
                <View key={p.id} style={styles.personRow}>
                  <Avatar name={p.name} size={60} />
                  <View style={styles.personInfo}>
                    <Text style={styles.personName}>{p.name}</Text>
                    <View style={styles.personButtons}>
                      <TouchableOpacity
                        style={styles.primaryBtn}
                        onPress={() => openChat(p)}
                      >
                        <Text style={styles.primaryBtnText}>Message</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.secondaryBtn}
                        onPress={() =>
                          showMessage("Friend request feature শীঘ্রই আসছে!")
                        }
                      >
                        <Text style={styles.secondaryBtnText}>Add friend</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                </View>
              ))
            )}
          </View>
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
                <Text style={styles.emptyText}>
                  Home থেকে প্রথম ভিডিও টি তুমি পোস্ট করো!
                </Text>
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
                এখনো কোনো Notification নেই। কেউ তোমার পোস্টে Like বা Comment
                করলে এখানে দেখা যাবে।
              </Text>
            ) : (
              notifications.map((n) => (
                <View key={n.id} style={styles.notifRow}>
                  <View
                    style={[
                      styles.notifIcon,
                      { backgroundColor: n.type === "like" ? BLUE : "#45BD62" },
                    ]}
                  >
                    <Ionicons
                      name={n.type === "like" ? "thumbs-up" : "chatbubble"}
                      size={16}
                      color="#fff"
                    />
                  </View>
                  <View style={styles.notifInfo}>
                    <Text style={styles.notifText}>
                      <Text style={styles.notifName}>{n.name}</Text>
                      {n.type === "like"
                        ? " reacted " +
                          (REACTIONS.find((r) => r.key === n.text)?.emoji ||
                            "👍") +
                          " to your post."
                        : " commented: " + n.text}
                    </Text>
                    {n.created_at ? (
                      <Text style={styles.notifTime}>
                        {formatDate(n.created_at)}
                      </Text>
                    ) : null}
                  </View>
                </View>
              ))
            )}
          </View>
        ) : null}

        {/* MENU / PROFILE */}
        {activeTab === "menu" ? (
          <>
            <View style={styles.profileCard}>
              <Avatar name={userName} size={72} />
              <Text style={styles.profileName}>{userName}</Text>
              <Text style={styles.profileEmail}>{session.user.email}</Text>
              <Text style={styles.profileStat}>
                {myPosts.length} {myPosts.length === 1 ? "post" : "posts"}
              </Text>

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
              <TouchableOpacity
                style={styles.primaryBtnWide}
                onPress={saveName}
                disabled={settingsLoading}
              >
                {settingsLoading ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <Text style={styles.primaryBtnText}>Save name</Text>
                )}
              </TouchableOpacity>
              <Text style={styles.settingsHint}>
                নাম বদলালে আগের পোস্টে পুরনো নামই দেখাবে, নতুন পোস্টে নতুন নাম
                আসবে।
              </Text>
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
              <TouchableOpacity
                style={styles.primaryBtnWide}
                onPress={changePassword}
                disabled={settingsLoading}
              >
                {settingsLoading ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <Text style={styles.primaryBtnText}>Change password</Text>
                )}
              </TouchableOpacity>
            </View>

            <View style={styles.menuList}>
              <TouchableOpacity
                style={styles.menuItem}
                onPress={() => showMessage("Help & support শীঘ্রই আসছে!")}
              >
                <View style={styles.menuItemIcon}>
                  <Ionicons name="help-circle" size={22} color="#050505" />
                </View>
                <Text style={styles.menuItemText}>Help & support</Text>
                <Ionicons name="chevron-forward" size={20} color="#65676B" />
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.menuItem}
                onPress={handleLogout}
                disabled={loading}
              >
                <View style={styles.menuItemIcon}>
                  <Ionicons name="log-out" size={20} color="#050505" />
                </View>
                <Text style={styles.menuItemText}>Log out</Text>
              </TouchableOpacity>
            </View>
          </>
        ) : null}

        <View style={{ height: 30 }} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  app: { flex: 1, backgroundColor: "#F0F2F5" },
  center: {
    justifyContent: "center",
    alignItems: "center",
    padding: 25,
  },
  loadingText: { color: "#65676B", marginTop: 10 },

  // HEADER
  header: {
    height: 58,
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  headerLogo: { fontSize: 27, fontWeight: "bold", color: BLUE },
  logoHub: { color: "#00C6FF" },
  headerActions: { flexDirection: "row", gap: 10 },
  headerIcon: {
    backgroundColor: "#E4E6EB",
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: "center",
    alignItems: "center",
  },
  badge: {
    position: "absolute",
    top: -3,
    right: -3,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: "#E41E3F",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  badgeText: { color: "#fff", fontSize: 10, fontWeight: "bold" },

  // TAB BAR
  tabBar: {
    flexDirection: "row",
    backgroundColor: "#FFFFFF",
    borderBottomWidth: 1,
    borderBottomColor: "#E4E6EB",
  },
  tabItem: {
    flex: 1,
    height: 48,
    alignItems: "center",
    justifyContent: "center",
    borderBottomWidth: 3,
    borderBottomColor: "transparent",
  },
  tabItemActive: { borderBottomColor: BLUE },

  feedScroll: { flex: 1 },
  feedContent: {
    width: "100%",
    maxWidth: 620,
    alignSelf: "center",
  },

  // COMPOSER
  composer: {
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 6,
    marginTop: 8,
    marginBottom: 8,
  },
  composerTop: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 50,
  },
  postInput: {
    flex: 1,
    marginLeft: 10,
    fontSize: 16,
    color: "#050505",
    minHeight: 42,
    paddingVertical: 8,
    ...(Platform.OS === "web" ? { outlineStyle: "none" } : {}),
  },
  previewBox: { position: "relative", marginTop: 10 },
  previewImage: {
    width: "100%",
    height: 260,
    borderRadius: 9,
    backgroundColor: "#F0F2F5",
    resizeMode: "contain",
  },
  previewVideo: {
    width: "100%",
    height: 260,
    borderRadius: 9,
    backgroundColor: "#000",
  },
  removeImage: {
    position: "absolute",
    right: 10,
    top: 10,
    backgroundColor: "rgba(0,0,0,0.65)",
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  composerDivider: {
    height: 1,
    backgroundColor: "#E4E6EB",
    marginTop: 8,
    marginBottom: 6,
  },
  composerActions: {
    flexDirection: "row",
    alignItems: "center",
  },
  composerAction: {
    flex: 1,
    flexDirection: "row",
    paddingVertical: 8,
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  composerActionText: { color: "#65676B", fontSize: 14, fontWeight: "600" },
  postButton: {
    backgroundColor: BLUE,
    paddingHorizontal: 22,
    paddingVertical: 8,
    borderRadius: 6,
    minWidth: 70,
    alignItems: "center",
  },
  postButtonText: { color: "#FFFFFF", fontWeight: "bold", fontSize: 15 },

  // STORIES
  storySection: {
    backgroundColor: "#FFFFFF",
    paddingVertical: 12,
    paddingHorizontal: 8,
    marginBottom: 8,
  },
  storyItem: { alignItems: "center", width: 76, marginRight: 4 },
  storyAdd: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: "#E7F3FF",
    alignItems: "center",
    justifyContent: "center",
  },
  storyRing: {
    width: 60,
    height: 60,
    borderRadius: 30,
    borderWidth: 3,
    borderColor: BLUE,
    alignItems: "center",
    justifyContent: "center",
  },
  storyName: {
    fontSize: 11,
    color: "#65676B",
    marginTop: 5,
    maxWidth: 70,
  },

  // POST CARD
  postCard: {
    backgroundColor: "#FFFFFF",
    marginBottom: 8,
    paddingTop: 12,
    paddingBottom: 0,
    overflow: "hidden",
    borderRadius: Platform.OS === "web" ? 8 : 0,
  },
  fbActionBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 14,
    paddingVertical: 4,
    minHeight: 48,
  },
  fbActionLeft: { flexDirection: "row", alignItems: "center", gap: 6 },
  fbAction: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 10,
    paddingRight: 14,
  },
  fbCount: { color: "#65676B", fontSize: 14, fontWeight: "600" },
  myReactionEmoji: { fontSize: 20 },
  likeWrap: { position: "relative" },
  reactionPicker: {
    position: "absolute",
    bottom: 46,
    left: 0,
    zIndex: 20,
    elevation: 10,
    flexDirection: "row",
    backgroundColor: "#FFFFFF",
    borderRadius: 30,
    paddingHorizontal: 6,
    paddingVertical: 4,
    shadowColor: "#000",
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
  },
  reactionOption: { paddingHorizontal: 5, paddingVertical: 2 },
  reactionEmoji: { fontSize: 30 },
  reactionSummary: { flexDirection: "row", alignItems: "center", gap: 6 },
  reactionIcons: { flexDirection: "row", alignItems: "center" },
  reactionIconCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: "#FFFFFF",
    borderWidth: 1.5,
    borderColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  reactionIconText: { fontSize: 15 },
  postHeader: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
  },
  postUserInfo: { flex: 1, marginLeft: 10 },
  postUserName: { fontSize: 15, fontWeight: "bold", color: "#050505" },
  postMetaRow: { flexDirection: "row", alignItems: "center", marginTop: 2 },
  postTime: { fontSize: 12, color: "#65676B" },
  moreButton: { padding: 6 },
  menuRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginHorizontal: 14,
    marginTop: 8,
    padding: 12,
    backgroundColor: "#F0F2F5",
    borderRadius: 8,
  },
  menuRowText: { color: "#E41E3F", fontWeight: "600", fontSize: 14 },
  postContent: {
    color: "#050505",
    fontSize: 16,
    lineHeight: 23,
    marginTop: 12,
    marginBottom: 12,
    paddingHorizontal: 14,
  },
  postImage: {
    width: "100%",
    backgroundColor: "#E4E6EB",
    marginTop: 4,
  },
  videoBox: {
    width: "100%",
    backgroundColor: "#000",
    marginTop: 4,
    overflow: "hidden",
  },
  postVideo: { width: "100%" },
  postStats: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 14,
    paddingVertical: 10,
    minHeight: 40,
  },
  likeSummary: { flexDirection: "row", alignItems: "center", gap: 6 },
  likeBadge: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: BLUE,
    alignItems: "center",
    justifyContent: "center",
  },
  statText: { color: "#65676B", fontSize: 14 },
  postDivider: {
    height: 1,
    backgroundColor: "#E4E6EB",
    marginHorizontal: 14,
  },
  postActions: {
    flexDirection: "row",
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  postAction: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
  },
  actionText: { color: "#65676B", fontSize: 14, fontWeight: "600" },
  likedText: { color: BLUE },

  // COMMENTS
  commentsBox: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderTopWidth: 1,
    borderTopColor: "#E4E6EB",
  },
  commentRow: { flexDirection: "row", marginBottom: 10 },
  commentBubbleWrap: { flex: 1, marginLeft: 8 },
  commentItem: {
    backgroundColor: "#F0F2F5",
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 16,
    alignSelf: "flex-start",
    maxWidth: "100%",
  },
  commentUser: { fontSize: 13, fontWeight: "bold", color: "#050505" },
  commentContent: { fontSize: 14, color: "#050505", marginTop: 2 },
  commentDate: { fontSize: 11, color: "#65676B", marginTop: 3, marginLeft: 12 },
  noComments: { color: "#65676B", fontSize: 13, paddingVertical: 8 },
  commentInputRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 4,
  },
  commentInput: {
    flex: 1,
    backgroundColor: "#F0F2F5",
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 9,
    color: "#050505",
    ...(Platform.OS === "web" ? { outlineStyle: "none" } : {}),
  },
  commentSend: { padding: 6 },

  // SECTIONS
  section: {
    backgroundColor: "#FFFFFF",
    padding: 14,
    marginTop: 8,
    marginBottom: 8,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: "bold",
    color: "#050505",
    marginBottom: 6,
  },

  // FRIENDS
  personRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
  },
  personInfo: { flex: 1, marginLeft: 12 },
  personName: { fontSize: 16, fontWeight: "bold", color: "#050505" },
  personButtons: { flexDirection: "row", gap: 8, marginTop: 8 },
  primaryBtn: {
    flex: 1,
    backgroundColor: BLUE,
    paddingVertical: 9,
    borderRadius: 7,
    alignItems: "center",
  },
  primaryBtnText: { color: "#fff", fontWeight: "bold", fontSize: 14 },
  secondaryBtn: {
    flex: 1,
    backgroundColor: "#E4E6EB",
    paddingVertical: 9,
    borderRadius: 7,
    alignItems: "center",
  },
  secondaryBtnText: { color: "#050505", fontWeight: "bold", fontSize: 14 },

  // NOTIFICATIONS
  notifRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
  },
  notifIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  notifInfo: { flex: 1, marginLeft: 12 },
  notifText: { fontSize: 14, color: "#050505", lineHeight: 20 },
  notifName: { fontWeight: "bold" },
  notifTime: { fontSize: 12, color: BLUE, marginTop: 2 },

  // PROFILE / MENU
  profileCard: {
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    padding: 20,
    marginTop: 8,
  },
  profileName: {
    fontSize: 22,
    fontWeight: "bold",
    color: "#050505",
    marginTop: 10,
  },
  profileEmail: { fontSize: 13, color: "#65676B", marginTop: 3 },
  profileStat: { fontSize: 13, color: "#65676B", marginTop: 6 },
  logoutBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#E4E6EB",
    paddingVertical: 11,
    borderRadius: 8,
    marginTop: 16,
    alignSelf: "stretch",
  },
  logoutText: { fontWeight: "bold", fontSize: 15, color: "#050505" },

  menuList: {
    backgroundColor: "#FFFFFF",
    marginTop: 8,
    paddingVertical: 4,
  },
  menuItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  menuItemIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#E4E6EB",
    alignItems: "center",
    justifyContent: "center",
  },
  menuItemText: {
    flex: 1,
    marginLeft: 12,
    fontSize: 16,
    fontWeight: "600",
    color: "#050505",
  },

  // SETTINGS
  settingsScroll: { flex: 1, backgroundColor: "#F0F2F5" },
  settingsCard: {
    backgroundColor: "#FFFFFF",
    padding: 14,
    marginTop: 8,
  },
  settingsHeading: {
    fontSize: 17,
    fontWeight: "bold",
    color: "#050505",
    marginBottom: 10,
  },
  settingsInfoRow: { flexDirection: "row", alignItems: "center" },
  settingsInput: {
    backgroundColor: "#F0F2F5",
    borderRadius: 9,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: "#050505",
    marginBottom: 10,
    ...(Platform.OS === "web" ? { outlineStyle: "none" } : {}),
  },
  settingsHint: { fontSize: 12, color: "#65676B", marginTop: 8, lineHeight: 17 },
  primaryBtnWide: {
    backgroundColor: BLUE,
    paddingVertical: 11,
    borderRadius: 8,
    alignItems: "center",
  },

  // MESSENGER
  messengerWrap: {
    flex: 1,
    width: "100%",
    maxWidth: 700,
    alignSelf: "center",
    backgroundColor: "#FFFFFF",
  },
  chatHeader: {
    height: 60,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#E4E6EB",
    gap: 8,
  },
  backButton: { padding: 8 },
  messengerTitle: { fontSize: 24, fontWeight: "bold", color: "#050505" },
  chatTitle: { flex: 1, fontSize: 17, fontWeight: "bold", color: "#050505" },
  peopleStrip: {
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#F0F2F5",
  },
  peopleItem: { alignItems: "center", width: 74, marginRight: 4 },
  peopleName: {
    fontSize: 12,
    color: "#050505",
    marginTop: 5,
    maxWidth: 68,
  },
  convoRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  convoInfo: { flex: 1, marginLeft: 12 },
  convoName: { fontSize: 16, color: "#050505" },
  convoLast: { fontSize: 13, color: "#65676B", marginTop: 3 },
  convoUnread: { fontWeight: "bold", color: "#050505" },
  unreadDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: BLUE,
    marginLeft: 8,
  },
  chatScroll: { flex: 1, backgroundColor: "#FFFFFF" },
  chatContent: { padding: 12, flexGrow: 1 },
  chatEmpty: { alignItems: "center", paddingVertical: 40 },
  chatEmptyName: {
    fontSize: 20,
    fontWeight: "bold",
    color: "#050505",
    marginTop: 10,
  },
  bubbleRow: { flexDirection: "row", marginBottom: 6 },
  bubbleRowMine: { justifyContent: "flex-end" },
  bubble: {
    maxWidth: "78%",
    paddingVertical: 8,
    paddingHorizontal: 13,
    borderRadius: 18,
  },
  bubbleMine: { backgroundColor: BLUE, borderBottomRightRadius: 4 },
  bubbleTheirs: { backgroundColor: "#E4E6EB", borderBottomLeftRadius: 4 },
  bubbleText: { fontSize: 15, color: "#050505" },
  bubbleTextMine: { color: "#FFFFFF" },
  bubbleTime: { fontSize: 10, color: "#65676B", marginTop: 3 },
  bubbleTimeMine: { color: "#D6E6FF", textAlign: "right" },
  chatInputBar: {
    flexDirection: "row",
    alignItems: "center",
    padding: 8,
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: "#E4E6EB",
    backgroundColor: "#FFFFFF",
  },
  chatInput: {
    flex: 1,
    backgroundColor: "#F0F2F5",
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 15,
    color: "#050505",
    ...(Platform.OS === "web" ? { outlineStyle: "none" } : {}),
  },
  sendButton: { padding: 6 },

  // EMPTY
  emptyFeed: {
    backgroundColor: "#FFFFFF",
    padding: 35,
    alignItems: "center",
  },
  emptyEmoji: { fontSize: 42 },
  emptyTitle: {
    fontSize: 19,
    fontWeight: "bold",
    color: BLUE,
    marginTop: 12,
  },
  emptyText: {
    fontSize: 13,
    color: "#65676B",
    textAlign: "center",
    marginTop: 8,
    lineHeight: 19,
  },

  // NOTICE
  feedNotice: {
    backgroundColor: "#E6F4EA",
    padding: 10,
    margin: 8,
    borderRadius: 8,
  },
  feedNoticeText: { color: "#050505", fontSize: 13, textAlign: "center" },
  notice: {
    padding: 12,
    borderRadius: 8,
    marginBottom: 15,
    textAlign: "center",
    color: "#1C1E21",
  },
  errorNotice: { backgroundColor: "#FCE8E6" },
  successNotice: { backgroundColor: "#E6F4EA" },

  // AUTH
  authContainer: { flex: 1, backgroundColor: "#F0F2F5" },
  authScroll: {
    flexGrow: 1,
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  authLogo: { fontSize: 42, fontWeight: "bold", color: BLUE },
  tagline: {
    fontSize: 15,
    color: "#65676B",
    marginTop: 7,
    marginBottom: 28,
  },
  authCard: {
    width: "100%",
    maxWidth: 430,
    backgroundColor: "#FFFFFF",
    padding: 23,
    borderRadius: 15,
    elevation: 4,
  },
  authTitle: {
    fontSize: 25,
    fontWeight: "bold",
    color: "#1C1E21",
    textAlign: "center",
  },
  authSubtitle: {
    fontSize: 13,
    color: "#65676B",
    textAlign: "center",
    marginTop: 8,
    marginBottom: 22,
  },
  input: {
    backgroundColor: "#F0F2F5",
    padding: 14,
    borderRadius: 9,
    marginBottom: 13,
    fontSize: 15,
    color: "#1C1E21",
  },
  loginButton: {
    backgroundColor: BLUE,
    padding: 14,
    borderRadius: 9,
    alignItems: "center",
    marginTop: 5,
  },
  buttonText: { color: "#FFFFFF", fontSize: 16, fontWeight: "bold" },
  switchButton: {
    backgroundColor: "#42B72A",
    padding: 13,
    borderRadius: 9,
    alignItems: "center",
    marginTop: 17,
  },
  switchText: { color: "#FFFFFF", fontWeight: "bold", fontSize: 14 },
  footer: { color: "#8A8D91", fontSize: 12, marginTop: 24 },
});

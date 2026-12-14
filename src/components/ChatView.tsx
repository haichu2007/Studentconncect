import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCheck,
  Mic,
  Paperclip,
  Phone,
  PhoneOff,
  Plus,
  Search,
  Send,
  Smile,
  Trash2,
  Users,
  Video,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { apiRequest } from '../lib/api.ts';
import type { ChatMessageItem, ConversationSummary, UserBundle } from '../types/app.ts';
import { ModalTransition, SkeletonBlock, SlideUp, TypingDots } from './MotionPrimitives.tsx';
import { SafeImage } from './SafeImage.tsx';

interface ChatViewProps {
  currentUser: UserBundle;
  initialConversationId: number | null;
  wsSocket: WebSocket | null;
  lastWsEvent: { event: string; payload: unknown; timestamp: number } | null;
}

const EMOJI_CHOICES = ['👋', '😄', '☕', '📚', '🎸', '✨', '❤️', '🔥', '🙌', '🎧'];

export function ChatView({
  currentUser,
  initialConversationId,
  wsSocket,
  lastWsEvent,
}: ChatViewProps) {
  const [directChats, setDirectChats] = useState<ConversationSummary[]>([]);
  const [groupChats, setGroupChats] = useState<ConversationSummary[]>([]);
  const [activeConvId, setActiveConvId] = useState<number | null>(initialConversationId);
  const [mobilePane, setMobilePane] = useState<'list' | 'thread'>(
    initialConversationId ? 'thread' : 'list',
  );
  const [tab, setTab] = useState<'direct' | 'group'>('direct');
  const [searchQuery, setSearchQuery] = useState('');
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [memberReads, setMemberReads] = useState<Array<{ userId: number; lastReadAt: string }>>([]);
  const [draft, setDraft] = useState('');
  const [showEmoji, setShowEmoji] = useState(false);
  const [typingFromPartner, setTypingFromPartner] = useState(false);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingMsgs, setLoadingMsgs] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Create group modal
  const [createGroupOpen, setCreateGroupOpen] = useState(false);
  const [groupTitle, setGroupTitle] = useState('');
  const [groupCategory, setGroupCategory] = useState('interest');
  const [groupTag, setGroupTag] = useState('');

  // Voice recording state
  const [recording, setRecording] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  // WebRTC Call Modal state
  const [callState, setCallState] = useState<{
    active: boolean;
    mode: 'audio' | 'video';
    partnerId: number;
    partnerName: string;
    status: 'calling' | 'incoming' | 'connected' | 'ended';
    incomingOffer?: RTCSessionDescriptionInit;
  } | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);

  const loadConversations = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!options?.silent) {
        setLoadingList(true);
      }
      try {
        const data = await apiRequest<{
          direct: ConversationSummary[];
          groups: ConversationSummary[];
        }>('/api/conversations');
        setDirectChats(data.direct);
        setGroupChats(data.groups);

        setActiveConvId((prev) => {
          if (initialConversationId) return initialConversationId;
          if (prev) return prev;
          if (data.direct[0]) return data.direct[0].id;
          return null;
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Không thể tải hội thoại.');
      } finally {
        if (!options?.silent) {
          setLoadingList(false);
        }
      }
    },
    [initialConversationId],
  );

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    if (initialConversationId) {
      setActiveConvId(initialConversationId);
      setMobilePane('thread');
    }
  }, [initialConversationId]);

  const activeConversation = useMemo(() => {
    return (
      directChats.find((c) => c.id === activeConvId) ||
      groupChats.find((c) => c.id === activeConvId) ||
      null
    );
  }, [directChats, groupChats, activeConvId]);

  const loadMessages = useCallback(async (convId: number) => {
    setLoadingMsgs(true);
    setError(null);
    try {
      const data = await apiRequest<{
        messages: ChatMessageItem[];
        members: Array<{ userId: number; lastReadAt: string }>;
      }>(`/api/conversations/${convId}/messages`);
      setMessages(data.messages);
      setMemberReads(data.members);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải tin nhắn.');
    } finally {
      setLoadingMsgs(false);
    }
  }, []);

  useEffect(() => {
    if (activeConvId && activeConversation?.isMember !== false) {
      loadMessages(activeConvId);
      setTypingFromPartner(false);
    } else {
      setMessages([]);
    }
  }, [activeConvId, activeConversation?.isMember, loadMessages]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, typingFromPartner]);

  const cleanupCall = useCallback(() => {
    pcRef.current?.close();
    pcRef.current = null;
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    localStreamRef.current = null;
    setCallState(null);
  }, []);

  // Listen to WebSocket events
  useEffect(() => {
    if (!lastWsEvent) return;
    const { event, payload } = lastWsEvent;

    if (event === 'message:new') {
      const msg = payload as ChatMessageItem;
      if (msg.conversationId === activeConvId) {
        setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      }
      loadConversations({ silent: true });
    } else if (event === 'message:recalled') {
      const { messageId } = payload as { messageId: number };
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId
            ? { ...m, isRecalled: true, content: 'Tin nhắn đã được thu hồi', attachments: [] }
            : m,
        ),
      );
    } else if (event === 'typing') {
      const p = payload as { conversationId?: number; fromUserId?: number; isTyping?: boolean };
      if (p.conversationId === activeConvId && p.fromUserId !== currentUser.user.id) {
        setTypingFromPartner(Boolean(p.isTyping));
      }
    } else if (event === 'call:offer') {
      const p = payload as {
        fromUserId: number;
        mode?: 'audio' | 'video';
        sdp: RTCSessionDescriptionInit;
      };
      setCallState({
        active: true,
        mode: p.mode || 'video',
        partnerId: p.fromUserId,
        partnerName: `Sinh viên #${p.fromUserId}`,
        status: 'incoming',
        incomingOffer: p.sdp,
      });
    } else if (event === 'call:answer') {
      const p = payload as { sdp: RTCSessionDescriptionInit };
      if (pcRef.current && p.sdp) {
        pcRef.current.setRemoteDescription(new RTCSessionDescription(p.sdp)).catch(() => {});
        setCallState((prev) => (prev ? { ...prev, status: 'connected' } : prev));
      }
    } else if (event === 'call:ice') {
      const p = payload as { candidate: RTCIceCandidateInit };
      if (pcRef.current && p.candidate) {
        pcRef.current.addIceCandidate(new RTCIceCandidate(p.candidate)).catch(() => {});
      }
    } else if (event === 'call:end' || event === 'call:reject') {
      cleanupCall();
    }
  }, [lastWsEvent, activeConvId, currentUser.user.id, loadConversations, cleanupCall]);

  async function sendMessagePayload(payload: {
    content: string;
    messageType?: 'text' | 'image' | 'video' | 'file' | 'voice' | 'call_event';
    attachment?: {
      fileName: string;
      mimeType: string;
      fileSize: number;
      url: string;
      durationSec?: number;
    };
  }) {
    if (!activeConvId) return;
    setError(null);
    try {
      const data = await apiRequest<{ message: ChatMessageItem }>(
        `/api/conversations/${activeConvId}/messages`,
        {
          method: 'POST',
          body: JSON.stringify(payload),
        },
      );
      setMessages((prev) =>
        prev.some((m) => m.id === data.message.id) ? prev : [...prev, data.message],
      );
      loadConversations({ silent: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể gửi tin nhắn.');
    }
  }

  async function handleSendText(e: FormEvent) {
    e.preventDefault();
    if (!draft.trim()) return;
    const text = draft.trim();
    setDraft('');
    setShowEmoji(false);
    if (activeConversation?.partnerId && wsSocket?.readyState === WebSocket.OPEN) {
      wsSocket.send(
        JSON.stringify({
          event: 'typing',
          targetUserId: activeConversation.partnerId,
          conversationId: activeConvId,
          payload: { isTyping: false },
        }),
      );
    }
    await sendMessagePayload({ content: text, messageType: 'text' });
  }

  function handleDraftChange(val: string) {
    setDraft(val);
    if (activeConversation?.partnerId && wsSocket?.readyState === WebSocket.OPEN) {
      wsSocket.send(
        JSON.stringify({
          event: 'typing',
          targetUserId: activeConversation.partnerId,
          conversationId: activeConvId,
          payload: { isTyping: val.length > 0 },
        }),
      );
    }
  }

  async function handleFileSelect(files: FileList | null) {
    if (!files || !files[0] || !activeConvId) return;
    const file = files[0];
    if (file.size > 1_200_000) {
      setError('Tệp đính kèm tối đa 1.2MB trong phiên bản hiện tại.');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result ?? '');
      const isImg = file.type.startsWith('image/');
      const isVid = file.type.startsWith('video/');
      await sendMessagePayload({
        content: isImg ? 'Đã gửi hình ảnh' : isVid ? 'Đã gửi video' : `Tệp: ${file.name}`,
        messageType: isImg ? 'image' : isVid ? 'video' : 'file',
        attachment: {
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          fileSize: file.size,
          url: dataUrl,
        },
      });
    };
    reader.readAsDataURL(file);
  }

  async function toggleVoiceRecord() {
    if (recording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setRecording(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      const chunks: BlobPart[] = [];
      mr.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      mr.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: 'audio/webm' });
        const reader = new FileReader();
        reader.onload = async () => {
          await sendMessagePayload({
            content: 'Tin nhắn thoại',
            messageType: 'voice',
            attachment: {
              fileName: 'voice-note.webm',
              mimeType: 'audio/webm',
              fileSize: blob.size,
              url: String(reader.result ?? ''),
              durationSec: 4,
            },
          });
        };
        reader.readAsDataURL(blob);
      };
      mediaRecorderRef.current = mr;
      mr.start();
      setRecording(true);
    } catch {
      setError('Trình duyệt chưa cấp quyền micro để ghi âm tin nhắn thoại.');
    }
  }

  async function handleRecallMessage(messageId: number) {
    await apiRequest(`/api/messages/${messageId}/recall`, { method: 'POST' });
    setMessages((prev) =>
      prev.map((m) =>
        m.id === messageId
          ? { ...m, isRecalled: true, content: 'Tin nhắn đã được thu hồi', attachments: [] }
          : m,
      ),
    );
  }

  async function handleJoinGroup(convId: number) {
    await apiRequest(`/api/conversations/group/${convId}/join`, { method: 'POST' });
    await loadConversations({ silent: true });
    setActiveConvId(convId);
    setMobilePane('thread');
  }

  async function handleCreateGroup(e: FormEvent) {
    e.preventDefault();
    const res = await apiRequest<{ conversation: { id: number } }>('/api/conversations/group', {
      method: 'POST',
      body: JSON.stringify({ title: groupTitle, groupCategory, groupTag }),
    });
    setCreateGroupOpen(false);
    setGroupTitle('');
    setGroupTag('');
    await loadConversations({ silent: true });
    setTab('group');
    setActiveConvId(res.conversation.id);
    setMobilePane('thread');
  }

  async function startWebRtcCall(mode: 'audio' | 'video') {
    if (!activeConversation?.partnerId) return;
    const partnerId = activeConversation.partnerId;
    setCallState({
      active: true,
      mode,
      partnerId,
      partnerName: activeConversation.title,
      status: 'calling',
    });

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: mode === 'video',
      });
      localStreamRef.current = stream;
      if (localVideoRef.current) localVideoRef.current.srcObject = stream;

      const pc = new RTCPeerConnection({
        iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
      });
      pcRef.current = pc;
      stream.getTracks().forEach((t) => pc.addTrack(t, stream));
      pc.ontrack = (ev) => {
        if (remoteVideoRef.current && ev.streams[0]) {
          remoteVideoRef.current.srcObject = ev.streams[0];
        }
      };
      pc.onicecandidate = (ev) => {
        if (ev.candidate && wsSocket?.readyState === WebSocket.OPEN) {
          wsSocket.send(
            JSON.stringify({
              event: 'call:ice',
              targetUserId: partnerId,
              payload: { candidate: ev.candidate },
            }),
          );
        }
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      if (wsSocket?.readyState === WebSocket.OPEN) {
        wsSocket.send(
          JSON.stringify({
            event: 'call:offer',
            targetUserId: partnerId,
            conversationId: activeConvId,
            payload: { mode, sdp: offer },
          }),
        );
      }
      await sendMessagePayload({
        content: mode === 'video' ? 'Đã bắt đầu cuộc gọi Video' : 'Đã bắt đầu cuộc gọi thoại',
        messageType: 'call_event',
      });
    } catch {
      setError('Không thể truy cập camera/micro cho cuộc gọi WebRTC.');
      cleanupCall();
    }
  }

  async function acceptIncomingCall() {
    if (!callState?.incomingOffer) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: callState.mode === 'video',
      });
      localStreamRef.current = stream;
      if (localVideoRef.current) localVideoRef.current.srcObject = stream;
      const pc = new RTCPeerConnection({
        iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
      });
      pcRef.current = pc;
      stream.getTracks().forEach((t) => pc.addTrack(t, stream));
      pc.ontrack = (ev) => {
        if (remoteVideoRef.current && ev.streams[0]) {
          remoteVideoRef.current.srcObject = ev.streams[0];
        }
      };
      pc.onicecandidate = (ev) => {
        if (ev.candidate && wsSocket?.readyState === WebSocket.OPEN) {
          wsSocket.send(
            JSON.stringify({
              event: 'call:ice',
              targetUserId: callState.partnerId,
              payload: { candidate: ev.candidate },
            }),
          );
        }
      };
      await pc.setRemoteDescription(new RTCSessionDescription(callState.incomingOffer));
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      wsSocket?.send(
        JSON.stringify({
          event: 'call:answer',
          targetUserId: callState.partnerId,
          payload: { sdp: answer },
        }),
      );
      setCallState((prev) => (prev ? { ...prev, status: 'connected' } : prev));
    } catch {
      cleanupCall();
    }
  }

  function endCall() {
    if (callState?.partnerId && wsSocket?.readyState === WebSocket.OPEN) {
      wsSocket.send(
        JSON.stringify({
          event: 'call:end',
          targetUserId: callState.partnerId,
        }),
      );
    }
    cleanupCall();
  }

  const displayedList = (tab === 'direct' ? directChats : groupChats).filter((c) =>
    c.title.toLowerCase().includes(searchQuery.toLowerCase()),
  );

  return (
    <div className="bg-white rounded-3xl border border-slate-200 overflow-hidden grid lg:grid-cols-12 min-h-[580px] lg:h-[calc(100vh-120px)]">
      {/* Left Sidebar: Conversations & Group Rooms */}
      <aside
        className={`lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 flex-col min-h-0 ${
          mobilePane === 'list' ? 'flex' : 'hidden lg:flex'
        }`}
      >
        <div className="p-4 border-b border-slate-100 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h1 className="font-display text-lg font-bold text-slate-900">Trò chuyện</h1>
            <motion.button
              whileTap={{ scale: 0.96 }}
              type="button"
              onClick={() => setCreateGroupOpen(true)}
              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tạo nhóm</span>
            </motion.button>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm kiếm hội thoại..."
              aria-label="Tìm kiếm hội thoại"
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
            />
          </div>

          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => setTab('direct')}
              className={`py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                tab === 'direct' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Cá nhân ({directChats.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('group')}
              className={`py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                tab === 'group' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Nhóm ({groupChats.length})
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {loadingList ? (
            <div className="p-4 space-y-3">
              <SkeletonBlock className="h-14 w-full" />
              <SkeletonBlock className="h-14 w-full" />
              <SkeletonBlock className="h-14 w-full" />
            </div>
          ) : displayedList.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              {tab === 'direct'
                ? 'Chưa có cuộc trò chuyện riêng nào. Hãy Match hai chiều để bắt đầu!'
                : 'Không tìm thấy phòng nhóm phù hợp.'}
            </div>
          ) : (
            displayedList.map((conv) => {
              const selected = conv.id === activeConvId;
              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => {
                    setActiveConvId(conv.id);
                    setMobilePane('thread');
                  }}
                  className={`w-full p-3.5 text-left flex items-center gap-3 hover:bg-slate-50 transition-colors cursor-pointer ${
                    selected ? 'bg-rose-50/70' : ''
                  }`}
                >
                  <div className="relative w-11 h-11 rounded-2xl bg-slate-100 shrink-0 flex items-center justify-center">
                    <div className="w-full h-full rounded-2xl overflow-hidden flex items-center justify-center">
                      {conv.type === 'group' ? (
                        <Users className="w-5 h-5 text-blue-600" />
                      ) : (
                        <SafeImage
                          src={conv.avatarUrl}
                          alt={conv.title}
                          fallbackLabel={conv.title}
                          className="w-full h-full object-cover"
                        />
                      )}
                    </div>
                    {conv.type === 'direct' && conv.isOnline === true && (
                      <span
                        className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-white"
                        aria-label="Đang online"
                      />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-bold text-slate-900 truncate">{conv.title}</p>
                      {conv.type === 'direct' && conv.isOnline === true && (
                        <span className="text-[11px] font-medium text-emerald-600 shrink-0">
                          Online
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 truncate mt-0.5">
                      {conv.lastMessage?.isRecalled
                        ? 'Tin nhắn đã thu hồi'
                        : conv.lastMessage?.content ||
                          (conv.type === 'group'
                            ? `${conv.memberCount ?? 1} thành viên · ${conv.groupTag ?? ''}`
                            : conv.subtitle)}
                    </p>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* Right Pane: Message Stream & Call Controls */}
      <section
        className={`lg:col-span-8 flex-col min-h-[540px] min-w-0 ${
          mobilePane === 'thread' ? 'flex' : 'hidden lg:flex'
        }`}
      >
        {!activeConversation ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
            <p className="font-display text-lg font-bold text-slate-900">
              Chọn một cuộc trò chuyện để bắt đầu
            </p>
            <p className="text-sm text-slate-600 mt-1 max-w-sm">
              Bạn có thể nhắn tin riêng với người đã Match hoặc tham gia các phòng chat theo trường,
              ngành và sở thích.
            </p>
            <button
              type="button"
              onClick={() => setMobilePane('list')}
              className="lg:hidden mt-4 min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold cursor-pointer"
            >
              Xem danh sách hội thoại
            </button>
          </div>
        ) : activeConversation.type === 'group' && !activeConversation.isMember ? (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-4">
            <button
              type="button"
              onClick={() => setMobilePane('list')}
              className="lg:hidden self-start inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Quay lại</span>
            </button>
            <Users className="w-10 h-10 text-blue-600" />
            <div>
              <h2 className="font-display text-xl font-bold text-slate-900">
                {activeConversation.title}
              </h2>
              <p className="text-sm text-slate-600 mt-1">
                {activeConversation.groupTag} · {activeConversation.memberCount} thành viên
              </p>
            </div>
            <motion.button
              whileTap={{ scale: 0.97 }}
              type="button"
              onClick={() => handleJoinGroup(activeConversation.id)}
              className="min-h-[44px] px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold cursor-pointer"
            >
              Tham gia phòng chat nhóm
            </motion.button>
          </div>
        ) : (
          <>
            {/* Conversation Header */}
            <div className="p-4 border-b border-slate-100 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={() => setMobilePane('list')}
                  aria-label="Quay lại danh sách hội thoại"
                  className="lg:hidden min-h-[38px] min-w-[38px] rounded-xl hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer shrink-0"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <div className="min-w-0">
                  <h2 className="font-display text-base font-bold text-slate-900 truncate">
                    {activeConversation.title}
                  </h2>
                  <div className="text-xs text-slate-500 truncate flex items-center gap-1.5">
                    {typingFromPartner ? (
                      <span className="inline-flex items-center gap-1 text-rose-600 font-medium">
                        <span>Đang nhập</span>
                        <TypingDots />
                      </span>
                    ) : activeConversation.type === 'group' ? (
                      <span>
                        {activeConversation.memberCount} thành viên · {activeConversation.groupTag}
                      </span>
                    ) : activeConversation.isOnline === true ? (
                      <span className="text-emerald-600 font-medium">Đang hoạt động</span>
                    ) : activeConversation.isOnline === null ? (
                      <span>Đã ẩn trạng thái online</span>
                    ) : (
                      <span>{activeConversation.subtitle}</span>
                    )}
                  </div>
                </div>
              </div>

              {activeConversation.type === 'direct' && (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => startWebRtcCall('audio')}
                    aria-label="Gọi thoại"
                    className="min-h-[40px] min-w-[40px] rounded-xl border border-slate-200 hover:bg-slate-50 flex items-center justify-center text-slate-700 cursor-pointer"
                  >
                    <Phone className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => startWebRtcCall('video')}
                    aria-label="Gọi video"
                    className="min-h-[40px] min-w-[40px] rounded-xl border border-slate-200 hover:bg-slate-50 flex items-center justify-center text-slate-700 cursor-pointer"
                  >
                    <Video className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>

            {error && (
              <div className="mx-4 mt-3 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs">
                {error}
              </div>
            )}

            {/* Message Thread */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/60">
              {loadingMsgs ? (
                <div className="space-y-3">
                  <SkeletonBlock className="h-12 w-2/3 rounded-2xl" />
                  <SkeletonBlock className="h-12 w-1/2 rounded-2xl ml-auto" />
                  <SkeletonBlock className="h-12 w-3/5 rounded-2xl" />
                </div>
              ) : messages.length === 0 ? (
                <p className="text-center text-xs text-slate-500 py-8">
                  Chưa có tin nhắn nào. Hãy gửi lời chào mở đầu nhé!
                </p>
              ) : (
                messages.map((msg) => {
                  const mine = msg.senderId === currentUser.user.id;
                  const readByPartner =
                    mine &&
                    memberReads.some(
                      (m) =>
                        m.userId !== currentUser.user.id &&
                        new Date(m.lastReadAt).getTime() >= new Date(msg.createdAt).getTime(),
                    );

                  return (
                    <SlideUp
                      key={msg.id}
                      className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}
                    >
                      {!mine && activeConversation.type === 'group' && (
                        <span className="text-[11px] font-medium text-slate-500 mb-1 px-1">
                          {msg.sender.displayName}
                        </span>
                      )}

                      <div
                        className={`max-w-[78%] rounded-2xl px-4 py-2.5 text-sm shadow-xs ${
                          msg.isRecalled
                            ? 'bg-slate-200 text-slate-500 italic'
                            : mine
                              ? 'bg-rose-600 text-white'
                              : 'bg-white border border-slate-200 text-slate-900'
                        }`}
                      >
                        {msg.attachments.map((att) => (
                          <div key={att.id} className="mb-2">
                            {att.mimeType.startsWith('image/') ? (
                              <img
                                src={att.url}
                                alt={att.fileName}
                                className="max-h-56 rounded-xl object-cover"
                              />
                            ) : att.mimeType.startsWith('audio/') ? (
                              <audio controls src={att.url} className="max-w-full" />
                            ) : (
                              <a
                                href={att.url}
                                download={att.fileName}
                                className="underline text-xs font-medium"
                              >
                                Tải tệp: {att.fileName}
                              </a>
                            )}
                          </div>
                        ))}
                        <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                      </div>

                      <div className="flex items-center gap-2 mt-1 px-1 text-[11px] text-slate-400">
                        <span className="font-mono-tabular">
                          {new Date(msg.createdAt).toLocaleTimeString('vi-VN', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                        {mine && !msg.isRecalled && (
                          <>
                            {readByPartner ? (
                              <span className="inline-flex items-center gap-0.5 text-blue-600">
                                <CheckCheck className="w-3.5 h-3.5" />
                                <span>Đã xem</span>
                              </span>
                            ) : (
                              <Check className="w-3.5 h-3.5" />
                            )}
                            <button
                              type="button"
                              onClick={() => handleRecallMessage(msg.id)}
                              aria-label="Thu hồi tin nhắn"
                              className="hover:text-rose-600 cursor-pointer inline-flex items-center gap-0.5"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Thu hồi</span>
                            </button>
                          </>
                        )}
                      </div>
                    </SlideUp>
                  );
                })
              )}

              {typingFromPartner && (
                <SlideUp className="flex items-start">
                  <div className="rounded-2xl bg-white border border-slate-200 px-3.5 py-2.5">
                    <TypingDots />
                  </div>
                </SlideUp>
              )}

              <div ref={messagesEndRef} />
            </div>

            {/* Emoji Bar */}
            {showEmoji && (
              <div className="px-4 py-2 border-t border-slate-100 bg-white flex flex-wrap gap-2">
                {EMOJI_CHOICES.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => setDraft((d) => d + em)}
                    className="w-8 h-8 rounded-lg hover:bg-slate-100 text-lg cursor-pointer"
                  >
                    {em}
                  </button>
                ))}
              </div>
            )}

            {/* Message Input */}
            <form
              onSubmit={handleSendText}
              className="p-3 border-t border-slate-200 bg-white flex items-center gap-2"
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,video/*,.pdf,.doc,.docx"
                className="hidden"
                onChange={(e) => handleFileSelect(e.target.files)}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                aria-label="Đính kèm ảnh hoặc tệp"
                className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-slate-100 text-slate-600 flex items-center justify-center cursor-pointer"
              >
                <Paperclip className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={toggleVoiceRecord}
                aria-label={recording ? 'Dừng ghi âm' : 'Ghi âm giọng nói'}
                className={`min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center cursor-pointer ${
                  recording ? 'bg-rose-100 text-rose-600' : 'hover:bg-slate-100 text-slate-600'
                }`}
              >
                <Mic className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setShowEmoji((v) => !v)}
                aria-label="Chọn biểu tượng cảm xúc"
                className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-slate-100 text-slate-600 flex items-center justify-center cursor-pointer"
              >
                <Smile className="w-4 h-4" />
              </button>

              <input
                type="text"
                value={draft}
                onChange={(e) => handleDraftChange(e.target.value)}
                placeholder="Nhập tin nhắn..."
                aria-label="Nhập nội dung tin nhắn"
                className="flex-1 min-h-[42px] px-3.5 py-2 rounded-xl bg-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-rose-500"
              />

              <motion.button
                whileTap={{ scale: 0.94 }}
                type="submit"
                aria-label="Gửi tin nhắn"
                className="min-h-[42px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Send className="w-4 h-4" />
                <span className="hidden sm:inline">Gửi</span>
              </motion.button>
            </form>
          </>
        )}
      </section>

      {/* Create Group Modal */}
      <ModalTransition
        open={createGroupOpen}
        onClose={() => setCreateGroupOpen(false)}
        ariaLabel="Tạo phòng chat nhóm mới"
        panelClassName="w-full max-w-md bg-white rounded-3xl border border-slate-200 p-6 space-y-4"
      >
        <form onSubmit={handleCreateGroup} className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-lg font-bold text-slate-900">
              Tạo phòng chat nhóm mới
            </h3>
            <button
              type="button"
              onClick={() => setCreateGroupOpen(false)}
              className="p-2 rounded-lg hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div>
            <label htmlFor="grp-title" className="block text-xs font-semibold text-slate-700 mb-1">
              Tên phòng nhóm
            </label>
            <input
              id="grp-title"
              type="text"
              required
              value={groupTitle}
              onChange={(e) => setGroupTitle(e.target.value)}
              placeholder="Ví dụ: Hội ôn thi IELTS K65"
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>

          <div>
            <label htmlFor="grp-cat" className="block text-xs font-semibold text-slate-700 mb-1">
              Phân loại nhóm
            </label>
            <select
              id="grp-cat"
              value={groupCategory}
              onChange={(e) => setGroupCategory(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm bg-white"
            >
              <option value="university">Theo trường đại học</option>
              <option value="major">Theo ngành học</option>
              <option value="interest">Theo sở thích</option>
              <option value="goal">Theo mục tiêu kết nối</option>
            </select>
          </div>

          <div>
            <label htmlFor="grp-tag" className="block text-xs font-semibold text-slate-700 mb-1">
              Chủ đề / Từ khóa
            </label>
            <input
              id="grp-tag"
              type="text"
              value={groupTag}
              onChange={(e) => setGroupTag(e.target.value)}
              placeholder="Ví dụ: Học tập, Âm nhạc..."
              className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>

          <button
            type="submit"
            className="w-full min-h-[44px] rounded-xl bg-slate-900 text-white text-sm font-semibold cursor-pointer"
          >
            Tạo phòng ngay
          </button>
        </form>
      </ModalTransition>

      {/* WebRTC Call Modal */}
      <ModalTransition
        open={Boolean(callState)}
        onClose={endCall}
        ariaLabel="Cuộc gọi WebRTC"
        panelClassName="w-full max-w-lg bg-slate-900 text-white rounded-3xl border border-slate-700 p-6 space-y-5 text-center"
      >
        {callState && (
          <>
            <h3 className="font-display text-xl font-bold">
              {callState.mode === 'video' ? 'Cuộc gọi Video' : 'Cuộc gọi thoại'} ·{' '}
              {callState.partnerName}
            </h3>
            <p className="text-sm text-slate-300">
              {callState.status === 'calling'
                ? 'Đang kết nối tín hiệu WebRTC...'
                : callState.status === 'incoming'
                  ? 'Cuộc gọi đến...'
                  : 'Đang kết nối trực tiếp'}
            </p>

            {callState.mode === 'video' && (
              <div className="grid grid-cols-2 gap-3">
                <video
                  ref={localVideoRef}
                  autoPlay
                  muted
                  playsInline
                  className="w-full aspect-video rounded-2xl bg-slate-800 object-cover"
                />
                <video
                  ref={remoteVideoRef}
                  autoPlay
                  playsInline
                  className="w-full aspect-video rounded-2xl bg-slate-800 object-cover"
                />
              </div>
            )}

            <div className="flex items-center justify-center gap-4 pt-2">
              {callState.status === 'incoming' && (
                <button
                  type="button"
                  onClick={acceptIncomingCall}
                  className="min-h-[48px] px-6 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer"
                >
                  Nghe máy
                </button>
              )}
              <button
                type="button"
                onClick={endCall}
                className="min-h-[48px] px-6 py-3 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <PhoneOff className="w-4 h-4" />
                <span>Kết thúc</span>
              </button>
            </div>
          </>
        )}
      </ModalTransition>
    </div>
  );
}

// All Supabase reads/writes for chats live here, so App.tsx stays simple.
// Every function is safe to call: on any error it logs and carries on,
// so a network problem never crashes the app.
import { supabase } from "./supabase";

export type StoredMsg = {
  role: "user" | "assistant";
  content: string;
  timestamp: number;
  feedback?: "like" | "dislike";
  attachments?: any[];
};
export type StoredChat = {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: StoredMsg[];
};

// Gives this install a (silent) account the first time, then reuses it.
export async function ensureSession(): Promise<boolean> {
  if (!supabase) return false;
  try {
    const { data } = await supabase.auth.getSession();
    if (data.session) return true;
    const { error } = await supabase.auth.signInAnonymously();
    if (error) throw error;
    return true;
  } catch (e) {
    console.warn("[supabase] sign-in failed:", e);
    return false;
  }
}

export async function loadChats(): Promise<StoredChat[]> {
  if (!(await ensureSession()) || !supabase) return [];
  try {
    const { data: chats, error } = await supabase
      .from("chats")
      .select("id,title,created_at,updated_at")
      .order("updated_at", { ascending: false })
      .limit(100);
    if (error) throw error;
    if (!chats?.length) return [];

    const byChat = new Map<string, StoredMsg[]>();
    const pageSize = 1000;
    for (let from = 0; ; from += pageSize) {
      const { data: rows, error: msgError } = await supabase
        .from("messages")
        .select("chat_id,role,content,ts,feedback,attachments")
        .in("chat_id", chats.map((c) => c.id))
        .order("ts", { ascending: true })
        .range(from, from + pageSize - 1);
      if (msgError) throw msgError;
      for (const r of rows ?? []) {
        const list = byChat.get(r.chat_id) ?? [];
        list.push({
          role: r.role,
          content: r.content,
          timestamp: Number(r.ts),
          feedback: r.feedback ?? undefined,
          attachments: r.attachments ?? undefined,
        });
        byChat.set(r.chat_id, list);
      }
      if (!rows || rows.length < pageSize) break;
    }

    return chats.map((c) => ({
      id: c.id,
      title: c.title,
      createdAt: new Date(c.created_at).getTime(),
      updatedAt: new Date(c.updated_at).getTime(),
      messages: byChat.get(c.id) ?? [],
    }));
  } catch (e) {
    console.warn("[supabase] load failed:", e);
    return [];
  }
}

// Saves a chat row plus the given messages (safe to call twice with the same message).
export async function saveMessages(
  chat: { id: string; title: string; createdAt: number },
  messages: StoredMsg[]
) {
  if (!(await ensureSession()) || !supabase) return;
  try {
    const { error: chatError } = await supabase.from("chats").upsert({
      id: chat.id,
      title: chat.title,
      created_at: new Date(chat.createdAt).toISOString(),
      updated_at: new Date().toISOString(),
    });
    if (chatError) throw chatError;
    const { error } = await supabase.from("messages").upsert(
      messages.map((m) => ({
        chat_id: chat.id,
        role: m.role,
        content: m.content,
        ts: m.timestamp,
        feedback: m.feedback ?? null,
        attachments: m.attachments ?? null,
      })),
      { onConflict: "chat_id,ts,role" }
    );
    if (error) throw error;
  } catch (e) {
    console.warn("[supabase] save failed:", e);
  }
}

export async function renameChat(chatId: string, title: string) {
  if (!(await ensureSession()) || !supabase) return;
  const { error } = await supabase.from("chats").update({ title }).eq("id", chatId);
  if (error) console.warn("[supabase] rename failed:", error);
}

export async function deleteChatRemote(chatId: string) {
  if (!(await ensureSession()) || !supabase) return;
  const { error } = await supabase.from("chats").delete().eq("id", chatId);
  if (error) console.warn("[supabase] delete failed:", error);
}

export async function clearChatRemote(chatId: string) {
  if (!(await ensureSession()) || !supabase) return;
  const { error } = await supabase.from("messages").delete().eq("chat_id", chatId);
  if (error) console.warn("[supabase] clear failed:", error);
  await supabase.from("chats").update({ title: "New conversation" }).eq("id", chatId);
}

export async function deleteAllChatsRemote() {
  if (!(await ensureSession()) || !supabase) return;
  // RLS limits this to the current user's rows only.
  const { error } = await supabase.from("chats").delete().not("id", "is", null);
  if (error) console.warn("[supabase] delete-all failed:", error);
}

export async function setFeedbackRemote(
  chatId: string,
  timestamp: number,
  feedback: "like" | "dislike" | null
) {
  if (!(await ensureSession()) || !supabase) return;
  const { error } = await supabase
    .from("messages")
    .update({ feedback })
    .eq("chat_id", chatId)
    .eq("ts", timestamp)
    .eq("role", "assistant");
  if (error) console.warn("[supabase] feedback failed:", error);
}

// Headers that prove to the Supabase functions that this app has a signed-in user.
export async function authHeaders(): Promise<Record<string, string>> {
  if (!(await ensureSession()) || !supabase) return {};
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}
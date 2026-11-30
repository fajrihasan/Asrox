"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import type { UserPreferences } from "@/lib/chat-types";
import { createClient } from "@/lib/supabase/server";
import { REMEMBER_SESSION_COOKIE } from "@/lib/supabase/session";
import { authCallbackUrl } from "@/lib/supabase/urls";
import { emailSchema, resetPasswordSchema } from "@/lib/validations/auth";

type ActionResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: string };

const profileUpdateSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Nama tampilan minimal 2 karakter.")
    .max(80, "Nama tampilan maksimal 80 karakter."),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .min(3, "Username minimal 3 karakter.")
    .max(24, "Username maksimal 24 karakter.")
    .regex(/^[a-z0-9_]+$/, "Username hanya boleh berisi huruf kecil, angka, dan garis bawah."),
  bio: z
    .string()
    .trim()
    .max(160, "Bio maksimal 160 karakter."),
});

const preferencesSchema = z.object({
  notifications: z.object({
    inAppAlerts: z.boolean(),
    browserNotifications: z.boolean(),
    soundEnabled: z.boolean(),
    messagePreview: z.boolean(),
  }),
  privacy: z.object({
    showOnlineStatus: z.boolean(),
    readReceipts: z.boolean(),
    allowFriendRequests: z.boolean(),
    allowGroupInvites: z.boolean(),
  }),
  motionEnabled: z.boolean(),
});

export async function updateProfileAction(input: {
  fullName: string;
  username: string;
  bio: string;
}): Promise<ActionResult<{ fullName: string; username: string; bio: string }>> {
  const parsed = profileUpdateSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Data profil tidak valid." };
  }

  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return { ok: false, error: "Sesi berakhir. Silakan masuk kembali." };

  const { error: profileError } = await supabase
    .from("profiles")
    .update({
      full_name: parsed.data.fullName,
      username: parsed.data.username,
      bio: parsed.data.bio || null,
    })
    .eq("id", user.id);

  if (profileError) {
    if (profileError.code === "23505") {
      return { ok: false, error: "Username tersebut sudah digunakan pengguna lain." };
    }
    return { ok: false, error: `Profil belum dapat diperbarui: ${profileError.message}` };
  }

  await supabase.auth.updateUser({
    data: {
      full_name: parsed.data.fullName,
      username: parsed.data.username,
    },
  });

  return { ok: true, data: parsed.data };
}

export async function updateAccountEmailAction(
  newEmail: string,
): Promise<ActionResult<{ email: string; message: string }>> {
  const parsed = emailSchema.safeParse({ email: newEmail });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Email tidak valid." };
  }

  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return { ok: false, error: "Sesi berakhir. Silakan masuk kembali." };

  if (user.email?.toLowerCase() === parsed.data.email) {
    return { ok: false, error: "Email baru sama dengan email saat ini." };
  }

  const { error } = await supabase.auth.updateUser(
    { email: parsed.data.email },
    { emailRedirectTo: authCallbackUrl("/") },
  );

  if (error) {
    return { ok: false, error: `Email belum dapat diubah: ${error.message}` };
  }

  return {
    ok: true,
    data: {
      email: parsed.data.email,
      message: "Tautan konfirmasi perubahan email telah dikirim ke email baru Anda.",
    },
  };
}

export async function changePasswordAction(input: {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}): Promise<ActionResult<undefined>> {
  const parsed = resetPasswordSchema.safeParse({
    password: input.newPassword,
    confirmPassword: input.confirmPassword,
  });
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Kata sandi tidak valid." };
  }

  if (!input.currentPassword) {
    return { ok: false, error: "Masukkan kata sandi saat ini terlebih dahulu." };
  }

  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user || !user.email) {
    return { ok: false, error: "Sesi berakhir. Silakan masuk kembali." };
  }

  const { error: verifyError } = await supabase.auth.signInWithPassword({
    email: user.email,
    password: input.currentPassword,
  });
  if (verifyError) {
    return { ok: false, error: "Kata sandi saat ini salah." };
  }

  const { error: updateError } = await supabase.auth.updateUser({
    password: parsed.data.password,
  });
  if (updateError) {
    return { ok: false, error: `Kata sandi belum dapat diperbarui: ${updateError.message}` };
  }

  return { ok: true, data: undefined };
}

export async function updateUserPreferencesAction(
  preferences: UserPreferences,
): Promise<ActionResult<UserPreferences>> {
  const parsed = preferencesSchema.safeParse(preferences);
  if (!parsed.success) {
    return { ok: false, error: "Pengaturan tidak valid." };
  }

  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return { ok: false, error: "Sesi berakhir. Silakan masuk kembali." };

  const { error } = await supabase.auth.updateUser({
    data: {
      preferences: parsed.data,
    },
  });

  if (error) {
    return { ok: false, error: "Pengaturan belum dapat disimpan ke akun." };
  }

  return { ok: true, data: parsed.data };
}

export async function signOutAllDevicesAction(): Promise<ActionResult<undefined>> {
  const supabase = await createClient();
  const { error } = await supabase.auth.signOut({ scope: "global" });
  if (error) {
    return { ok: false, error: "Gagal keluar dari semua perangkat. Coba lagi." };
  }

  const cookieStore = await cookies();
  cookieStore.delete(REMEMBER_SESSION_COOKIE);
  redirect("/login");
}

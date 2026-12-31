import { router } from 'expo-router';
import type { QueryClient } from '@tanstack/react-query';
import { ApiClientError } from '@lotmorewins/api-client';
import { useAuthStore } from '../store/auth-store';

/** The server says this session's account was deleted (in the app on another phone, or on the website). */
export function isAccountDeletedError(error: unknown): boolean {
  return error instanceof ApiClientError && error.status === 410 && error.code === 'PARTNER_DELETED';
}

let leaving = false;
/** The partner is deleting the account on this screen: its own goodbye screen signs out, not the global handler. */
let deletingHere = false;

export function setDeletingHere(value: boolean) {
  deletingHere = value;
}

/**
 * Ends the session of a deleted account on this device: clears the stored session and every cached
 * query, then opens the sign-in page. No push unregister call: the server already removed this
 * account's devices, and the session can no longer call it.
 */
export async function leaveDeletedAccount(queryClient: QueryClient): Promise<void> {
  if (leaving || deletingHere) return;
  leaving = true;
  try {
    await useAuthStore.getState().logout();
    queryClient.clear();
    router.replace('/(auth)/login');
  } finally {
    leaving = false;
  }
}

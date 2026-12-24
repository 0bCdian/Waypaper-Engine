type IPCEnvelope<T> = {
  success: boolean;
  data?: T;
  error?: string;
};

export function unwrapIPCResponse<T>(channel: string, response: unknown): T {
  const wrapped = response as IPCEnvelope<T>;
  if (!wrapped?.success) {
    throw new Error(wrapped?.error ?? `${channel} failed`);
  }
  return wrapped.data as T;
}

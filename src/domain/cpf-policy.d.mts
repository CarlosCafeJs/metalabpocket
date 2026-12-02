export type CpfPendingStatus = 'complete' | 'pending' | 'expired' | 'unknown';
export declare const CPF_PENDING_WINDOW_MS: number;
export declare function normalizeCpf(value: string | null | undefined): string;
export declare function isValidCpf(value: string | null | undefined): boolean;
export declare function getCpfPendingStatus(expiresAt: string | Date | null | undefined, nowMs: number): CpfPendingStatus;


import { z } from "zod";

export const verifyEmailSchema = z.object({
  token: z.string().trim().min(1).max(256),
});

export const resendVerificationSchema = z.object({
  email: z
    .string()
    .trim()
    .email()
    .max(254)
    .transform((value) => value.toLowerCase()),
});

import { z } from "zod";

export const giftFeedbackInput = z
  .object({
    message: z.string().trim().max(140).optional(),
    reaction: z.enum(["❤️", "🎉", "🙏", "😊"]).optional(),
    rating: z.number().int().min(1).max(5).optional(),
  })
  .strict()
  .refine((feedback) => Boolean(feedback.message || feedback.reaction || feedback.rating), {
    message: "Include a thank-you message, reaction, or rating.",
  });


import prisma from "../lib/prisma.js";
import { hashVerificationToken } from "../utils/verification-token.js";

export async function verifyEmail(token: string): Promise<void> {
  const tokenHash = hashVerificationToken(token);

  await prisma.$transaction(async (tx) => {
    // Find an unused, unexpired verification token.
    const verificationToken =
      await tx.emailVerificationToken.findFirst({
        where: {
          tokenHash,
          usedAt: null,
          expiresAt: {
            gt: new Date(),
          },
        },
      });

    if (!verificationToken) {
      throw new Error("Invalid or expired verification token.");
    }

    // Check whether the associated user exists and is unverified.
    const user = await tx.user.findUnique({
      where: {
        id: verificationToken.userId,
      },
      select: {
        emailVerifiedAt: true,
      },
    });

    if (!user || user.emailVerifiedAt !== null) {
      throw new Error("Email is already verified or user does not exist.");
    }

    const now = new Date();

    // Consume the selected token only if it is still valid.
    const consumedToken = await tx.emailVerificationToken.updateMany({
      where: {
        id: verificationToken.id,
        usedAt: null,
        expiresAt: {
          gt: now,
        },
      },
      data: {
        usedAt: now,
      },
    });

    if (consumedToken.count !== 1) {
      throw new Error("Verification token has already been used.");
    }

    // Mark the user's email as verified.
    await tx.user.update({
      where: {
        id: verificationToken.userId,
      },
      data: {
        emailVerifiedAt: now,
      },
    });

    // Invalidate every other outstanding verification token.
    await tx.emailVerificationToken.updateMany({
      where: {
        userId: verificationToken.userId,
        usedAt: null,
      },
      data: {
        usedAt: now,
      },
    });
  });
}

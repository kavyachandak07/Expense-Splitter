import { verifyPassword } from "../utils/password.js";
import { generateAccessToken } from "../utils/jwt.js";
import { Prisma } from "../generated/prisma/client.js";
import prisma from "../lib/prisma.js";
import { hashPassword } from "../utils/password.js";
import {
  generateVerificationToken,
  hashVerificationToken,
} from "../utils/verification-token.js";
import { AppError } from "../errors/AppError.js";

interface RegisterInput {
  name: string;
  email: string;
  password: string;
}

export async function registerUser(input: RegisterInput) {
  const passwordHash = await hashPassword(input.password);

  const verificationToken = generateVerificationToken();
  const tokenHash = hashVerificationToken(verificationToken);

  const expiresAt = new Date(Date.now() + 30 * 60 * 1000);

  try {
    const user = await prisma.$transaction(async (tx) => {
      const newUser = await tx.user.create({
        data: {
          name: input.name,
          email: input.email,
          passwordHash,
        },
        select: {
          id: true,
          name: true,
          email: true,
          createdAt: true,
        },
      });

      await tx.emailVerificationToken.create({
        data: {
          userId: newUser.id,
          tokenHash,
          expiresAt,
        },
      });

      return newUser;
    });

    return {
      user,
      verificationToken,
    };
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw new Error("An account with this email already exists.");
    }

    throw error;
  }
}


export async function loginUser(input: {
  email: string;
  password: string;
}) {
  const user = await prisma.user.findUnique({
    where: { email: input.email },
  });

  // Use the same error for unknown email and incorrect password.
  if (!user || !(await verifyPassword(input.password, user.passwordHash))) {
    throw new AppError("Invalid email or password.", 401);
  }

  if (!user.emailVerifiedAt) {
    throw new Error("Please verify your email before logging in.");
  }

  const accessToken = generateAccessToken(user.id);

  return {
    accessToken,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
    },
  };
}

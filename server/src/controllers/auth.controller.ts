
import type { Request, Response, NextFunction } from "express";

import { registerUser } from "../services/auth.service.js";
import { sendVerificationEmail } from "../services/email.service.js";
import { verifyEmail } from "../services/email-verification.service.js";
import { loginUser } from "../services/auth.service.js";

export async function register(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    // Step 1: Create the user and verification token.
    const { user, verificationToken } = await registerUser(req.body);

    // Step 2: Send the verification email.
    await sendVerificationEmail({
      email: user.email,
      token: verificationToken,
    });

    // Step 3: Return safe user information.
    res.status(201).json({
      success: true,
      message: "Registration successful. Please verify your email.",
      data: {
        user,
      },
    });
  } catch (error) {
    // Pass unexpected errors to Express error-handling middleware.
    next(error);
  }
}


export async function verifyEmailController(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    await verifyEmail(req.body.token);

    res.status(200).json({
      success: true,
      message: "Email verified successfully. You can now log in.",
    });
  } catch (error) {
    next(error);
  }
}


export async function login(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const result = await loginUser(req.body);

    res.status(200).json({
      success: true,
      message: "Login successful",
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

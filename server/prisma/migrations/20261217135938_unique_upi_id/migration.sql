/*
  Warnings:

  - A unique constraint covering the columns `[upiId]` on the table `User` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateIndex
CREATE UNIQUE INDEX "User_upiId_key" ON "User"("upiId");

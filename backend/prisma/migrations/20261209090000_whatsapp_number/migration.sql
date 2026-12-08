ALTER TABLE "User" ADD COLUMN "whatsapp" TEXT;

CREATE UNIQUE INDEX "User_whatsapp_key" ON "User"("whatsapp");

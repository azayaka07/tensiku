CREATE TYPE "TreatmentMedicationChange" AS ENUM (
    'CONTINUED',
    'ADDED',
    'REPLACED',
    'DOSE_INCREASED',
    'DOSE_REDUCED',
    'STOPPED'
);

CREATE TABLE "TreatmentVisit" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "visitedAt" TIMESTAMP(3) NOT NULL,
    "clinic" TEXT,
    "clinician" TEXT,
    "systolic" INTEGER,
    "diastolic" INTEGER,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TreatmentVisit_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "TreatmentVisitMedication" (
    "id" TEXT NOT NULL,
    "visitId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "strength" TEXT,
    "dosage" TEXT,
    "changeType" "TreatmentMedicationChange" NOT NULL,
    "previousName" TEXT,
    "previousDosage" TEXT,
    CONSTRAINT "TreatmentVisitMedication_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "TreatmentVisit_userId_visitedAt_idx" ON "TreatmentVisit"("userId", "visitedAt");

ALTER TABLE "TreatmentVisit"
ADD CONSTRAINT "TreatmentVisit_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "TreatmentVisitMedication"
ADD CONSTRAINT "TreatmentVisitMedication_visitId_fkey"
FOREIGN KEY ("visitId") REFERENCES "TreatmentVisit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

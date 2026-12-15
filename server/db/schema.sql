-- CreateTable
CREATE TABLE "Dataset" (
    "name" TEXT NOT NULL PRIMARY KEY,
    "data" TEXT NOT NULL
);

-- CreateTable
CREATE TABLE "State" (
    "name" TEXT NOT NULL PRIMARY KEY,
    "key" TEXT NOT NULL,
    "ord" INTEGER NOT NULL,
    "evs" REAL NOT NULL,
    "chargers" INTEGER NOT NULL,
    "evsPerCharger" REAL,
    "coverageShare" REAL NOT NULL,
    "gapBand" INTEGER NOT NULL,
    "chargersToAdd2030" REAL NOT NULL,
    "data" TEXT NOT NULL
);

-- CreateTable
CREATE TABLE "District" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "ord" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "stateName" TEXT NOT NULL,
    "lat" REAL NOT NULL,
    "lon" REAL NOT NULL,
    "evs" REAL NOT NULL,
    "chargers" INTEGER NOT NULL,
    "evsPerCharger" REAL,
    "gapScore" REAL,
    "gapBand" INTEGER NOT NULL,
    "chargersToAdd2030" REAL,
    "data" TEXT NOT NULL,
    CONSTRAINT "District_stateName_fkey" FOREIGN KEY ("stateName") REFERENCES "State" ("name") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Charger" (
    "ord" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "lat" REAL NOT NULL,
    "lon" REAL NOT NULL,
    "sourceIdx" INTEGER NOT NULL,
    "source" TEXT NOT NULL,
    "operator" TEXT NOT NULL,
    "districtId" TEXT NOT NULL,
    "stateName" TEXT NOT NULL,
    CONSTRAINT "Charger_districtId_fkey" FOREIGN KEY ("districtId") REFERENCES "District" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Site" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "ord" INTEGER NOT NULL,
    "districtId" TEXT NOT NULL,
    "data" TEXT NOT NULL,
    CONSTRAINT "Site_districtId_fkey" FOREIGN KEY ("districtId") REFERENCES "District" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Corridor" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "ord" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "data" TEXT NOT NULL
);

-- CreateTable
CREATE TABLE "City" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "ord" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "data" TEXT NOT NULL
);

-- CreateTable
CREATE TABLE "Reference" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "category" TEXT NOT NULL,
    "dataset" TEXT NOT NULL,
    "state" TEXT,
    "data" TEXT NOT NULL
);

-- CreateTable
CREATE TABLE "Conversation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "context" TEXT NOT NULL,
    "createdAt" TEXT NOT NULL,
    "updatedAt" TEXT NOT NULL
);

-- CreateTable
CREATE TABLE "Turn" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT,
    "conversationId" TEXT NOT NULL,
    "ord" INTEGER NOT NULL,
    "question" TEXT NOT NULL,
    "memory" TEXT NOT NULL,
    "answer" TEXT NOT NULL,
    "costUsd" REAL NOT NULL,
    "ms" INTEGER NOT NULL,
    "createdAt" TEXT NOT NULL,
    CONSTRAINT "Turn_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "Conversation" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AnswerCache" (
    "key" TEXT NOT NULL PRIMARY KEY,
    "answer" TEXT NOT NULL,
    "createdAt" TEXT NOT NULL
);

-- CreateTable
CREATE TABLE "AiLedger" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT DEFAULT 1,
    "spentUsd" REAL NOT NULL,
    "calls" INTEGER NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "State_key_key" ON "State"("key");

-- CreateIndex
CREATE UNIQUE INDEX "State_ord_key" ON "State"("ord");

-- CreateIndex
CREATE UNIQUE INDEX "District_ord_key" ON "District"("ord");

-- CreateIndex
CREATE INDEX "District_stateName_idx" ON "District"("stateName");

-- CreateIndex
CREATE INDEX "District_name_idx" ON "District"("name");

-- CreateIndex
CREATE INDEX "District_gapBand_idx" ON "District"("gapBand");

-- CreateIndex
CREATE INDEX "Charger_districtId_idx" ON "Charger"("districtId");

-- CreateIndex
CREATE INDEX "Charger_stateName_idx" ON "Charger"("stateName");

-- CreateIndex
CREATE UNIQUE INDEX "Site_ord_key" ON "Site"("ord");

-- CreateIndex
CREATE INDEX "Site_districtId_idx" ON "Site"("districtId");

-- CreateIndex
CREATE UNIQUE INDEX "Corridor_ord_key" ON "Corridor"("ord");

-- CreateIndex
CREATE UNIQUE INDEX "City_ord_key" ON "City"("ord");

-- CreateIndex
CREATE INDEX "Reference_category_state_idx" ON "Reference"("category", "state");

-- CreateIndex
CREATE INDEX "Reference_dataset_idx" ON "Reference"("dataset");

-- CreateIndex
CREATE UNIQUE INDEX "Turn_conversationId_ord_key" ON "Turn"("conversationId", "ord");


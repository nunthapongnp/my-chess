# Software Requirements Specification (SRS)
## Project: Client-Side Chess Web Application (Play & Analyze)

---

## 1. ภาพรวมโปรเจกต์ (Project Overview)
เว็บแอปพลิเคชันหมากรุกสากลแบบ **100% Client-Side** ที่ทำงานบนเบราว์เซอร์ของผู้ใช้โดยตรง (ไม่ต้องมี Backend Server) ผู้ใช้สามารถเล่นหมากรุกกับบอท Stockfish ปรับระดับความเก่งได้, วิเคราะห์เกมหลังจบการแข่งขันแบบเจาะลึก (คล้าย Chess.com / Lichess), รวมถึงนำเข้าประวัติการเล่นจากแพลตฟอร์มอื่นมาวิเคราะห์ได้

---

## 2. เทคโนโลยีและสถาปัตยกรรม (Tech Stack & Architecture)

### Core Stack
* **Build Tool:** Vite
* **Framework:** React 18+ (แนะนำให้ใช้ TypeScript เพื่อจัดการ Type ของข้อมูลหมากรุกและ Engine)
* **Styling:** Tailwind CSS (สำหรับจัด Layout และ Responsive UI)
* **State Management:** Zustand หรือ React Context API

### Chess & Engine Libraries
* **Game Logic:** `chess.js` (จัดการกฎกติกา, Legal Moves, FEN, PGN, Checkmate/Draw detection)
* **Board UI:** `react-chessboard` (รองรับ Drag & Drop, Click-to-move, Custom Arrows, Square Highlighting)
* **Chess Engine:** `stockfish.js` / `stockfish.wasm` (รันผ่าน **Web Worker** เพื่อไม่ให้ UI ค้าง)

### Data Visualization & Storage
* **Chart:** `recharts` หรือ `chart.js` (สำหรับแสดงกราฟ Evaluation ตลอดทั้งเกม)
* **Local Storage:** `localStorage` (สำหรับเก็บการตั้งค่า) และ `IndexedDB` ผ่าน `Dexie.js` (สำหรับเก็บประวัติเกมและผลวิเคราะห์ที่มีขนาดใหญ่)

---

## 3. ข้อกำหนดด้านฟังก์ชัน (Functional Requirements)

### 3.1 โหมดเล่นกับบอท (Play vs. Stockfish)
* **Game Setup:**
  * เลือกฝั่งที่ต้องการเล่น: ขาว (White), ดำ (Black), หรือ สุ่ม (Random)
  * ปรับระดับความเก่งของบอท: ระดับ 1–20 (อ้างอิงจาก UCI `Skill Level` หรือกำหนด `UCI_Elo` ตั้งแต่ 800 – 3000+)
  * (Optional) ตั้งค่าเวลาการเล่น (Time Control) เช่น 5+0, 10+0, หรือไม่จำกัดเวลา
* **In-Game Controls:**
  * แสดงช่องที่สามารถเดินได้ (Legal Move Hints) เมื่อคลิกเลือกตัวหมาก
  * ปุ่มควบคุม: ย้อนตาเดิน (Undo / Takeback), ขอยอมแพ้ (Resign), เริ่มเกมใหม่ (New Game), พลิกกระดาน (Flip Board)
  * เสียงประกอบ (Sound Effects) เมื่อเดินหมาก, กินหมาก, รุก (Check), และจบเกม
* **Game Over:**
  * แสดง Modal สรุปผล (ชนะ/แพ้/เสมอ พร้อมเหตุผล เช่น Checkmate, Stalemate, Threefold Repetition)
  * ปุ่มลัด **"Analyze Game"** เพื่อส่ง PGN ของเกมที่เพิ่งจบเข้าสู่โหมดวิเคราะห์ทันที

### 3.2 โหมดวิเคราะห์เกม (Analyze Mode)
* **Engine Analysis:**
  * ประมวลผล PGN ทีละตาเดิน (Ply) ด้วย Stockfish เพื่อหาค่า Evaluation (Centipawns หรือ Mate in $N$) และ Best Move
  * แสดงความคืบหน้า (Progress Bar) ระหว่างที่ Engine กำลังวิเคราะห์ทั้งเกม
* **Visual Indicators:**
  * **Eval Bar:** แถบแสดงความได้เปรียบด้านข้างกระดาน (ปรับสัดส่วนสีขาว/ดำตามค่า Eval แบบ Real-time)
  * **Best Move Arrow:** วาดลูกศรบนกระดานเพื่อชี้ตาเดินที่ดีที่สุดที่ Engine แนะนำ
  * **Evaluation Graph:** กราฟเส้นแสดงความได้เปรียบ-เสียเปรียบตั้งแต่ตาแรกจนจบเกม สามารถคลิกที่จุดบนกราฟเพื่อข้ามไปยังตานั้นได้
* **Move Classification (การจัดเกรดตาเดิน):**
  * คำนวณความคลาดเคลื่อน (Centipawn Loss / Win% Drop) ระหว่างตาที่เดินจริงกับ Best Move เพื่อติดป้ายกำกับ:
    * `Best` / `Excellent`
    * `Good`
    * `Inaccuracy` (?!)
    * `Mistake` (?)
    * `Blunder` (??)
* **Interactive Review:**
  * สามารถกดปุ่มลูกศรซ้าย/ขวา (หรือคลิกที่ Move List) เพื่อเลื่อนดูทีละตา
  * รองรับการลองเดินหมากนอกเหนือจากเกมจริง (Exploration / Variation) โดยให้ Engine ประเมินตาที่ลองเดินใหม่แบบ Real-time

### 3.3 การนำเข้าข้อมูลจากภายนอก (Import & External APIs)
* **Manual Import:**
  * ช่องสำหรับวางข้อความ **PGN** (ทั้งเกม) หรือ **FEN** (สถานะกระดานเฉพาะจุด) พร้อมระบบ Validate ความถูกต้อง
* **Chess.com Integration:**
  * ช่องกรอก Username ของ Chess.com
  * ดึงรายการ Archives จาก `https://api.chess.com/pub/player/{username}/games/archives`
  * แสดงรายการเกมล่าสุดให้ผู้ใช้เลือกคลิกเพื่อนำเข้าสู่โหมดวิเคราะห์ได้ทันที
* **Lichess Integration:**
  * ช่องกรอก Username ของ Lichess
  * ดึงเกมล่าสุดจาก `https://lichess.org/api/games/user/{username}?max=20` (รองรับ Header `Accept: application/x-ndjson` หรือ PGN)
  * แสดงรายการเกมพร้อมผลแพ้-ชนะ เพื่อให้เลือกนำเข้ามาวิเคราะห์

### 3.4 ประวัติการเล่น (Local History)
* บันทึกเกมที่เล่นกับบอทและเกมที่ Import เข้ามาลงในเครื่องอัตโนมัติ
* สามารถกดเปิดดูซ้ำ, ลบเกม, หรือ Export ออกมาเป็นไฟล์ `.pgn` ได้

---

## 4. ข้อกำหนดด้านเทคนิคและประสิทธิภาพ (Non-Functional Requirements)

1. **Non-blocking UI:** การคำนวณของ Stockfish ทั้งหมด **ต้อง** ทำงานใน Web Worker แยกจาก Main Thread
2. **Engine Compatibility:**
   * ค่าเริ่มต้นแนะนำให้ใช้ `stockfish.wasm` แบบ **Single-threaded** เพื่อให้สามารถ Deploy บน Static Hosting ทั่วไป (เช่น Vercel, Netlify, GitHub Pages) ได้โดยไม่ต้องตั้งค่า Server Header ซับซ้อน
   * หากต้องการอัปเกรดเป็น **Multi-threaded** จะต้องตั้งค่า HTTP Headers ดังนี้ใน `vite.config.ts` และ Hosting:
     * `Cross-Origin-Opener-Policy: same-origin`
     * `Cross-Origin-Embedder-Policy: require-corp`
3. **Responsive Design:** รองรับการใช้งานทั้งบน Desktop (กระดานอยู่ซ้าย, แผงควบคุมและ Move List อยู่ขวา) และ Mobile (กระดานอยู่บน, แผงควบคุมอยู่ล่าง)
4. **Offline Capability:** โหมดเล่นกับบอทและโหมดวิเคราะห์ต้องสามารถทำงานได้แม้ไม่มีอินเทอร์เน็ต (ยกเว้นฟีเจอร์ดึงเกมจาก Chess.com / Lichess API)

---

## 5. โครงสร้างข้อมูลหลัก (Core Data Models)

```typescript
// ข้อมูลการวิเคราะห์ในแต่ละตาเดิน (1 Ply)
export interface MoveAnalysis {
  ply: number;
  fen: string;
  moveSan: string;           // เช่น "Nf3", "e4"
  moveUci: string;           // เช่น "g1f3", "e2e4"
  evalScore: number | null;  // หน่วยเป็น Centipawn (บวก = ขาวได้เปรียบ)
  mateIn: number | null;     // จำนวนตาที่จะรุกฆาต (บวก = ขาวรุกฆาต, ลบ = ดำรุกฆาต)
  bestMoveUci: string;       // ตาเดินที่ดีที่สุดจาก Stockfish
  classification?: 'best' | 'good' | 'inaccuracy' | 'mistake' | 'blunder';
}

// ข้อมูลเกมที่เก็บใน Local History
export interface SavedGame {
  id: string;
  source: 'bot' | 'pgn' | 'chess.com' | 'lichess';
  whitePlayer: string;
  blackPlayer: string;
  result: '1-0' | '0-1' | '1/2-1/2' | '*';
  pgn: string;
  date: string;
  analysis?: MoveAnalysis[]; // เก็บผลวิเคราะห์ไว้ไม่ต้องคำนวณซ้ำ
}
```

---

## 6. โครงสร้างโฟลเดอร์แนะนำ (Suggested Project Structure)

```text
src/
├── assets/              # เสียงหมากรุก (move.mp3, capture.mp3, check.mp3)
├── components/
│   ├── board/           # ChessBoardWrapper, EvalBar
│   ├── analysis/        # EvalGraph, MoveList, AnalysisControls
│   ├── import/          # PgnModal, ChessComImport, LichessImport
│   └── layout/          # Navbar, Sidebar
├── hooks/
│   ├── useStockfish.ts  # จัดการ Web Worker และการสื่อสาร UCI
│   └── useChessGame.ts  # จัดการ State ของ chess.js
├── services/
│   ├── chessComApi.ts   # Fetch API ของ Chess.com
│   ├── lichessApi.ts    # Fetch API ของ Lichess
│   └── db.ts            # จัดการ IndexedDB (Dexie)
├── utils/
│   └── classification.ts # สูตรคำนวณเกรดตาเดิน (Blunder, Mistake, etc.)
└── pages/
    ├── PlayPage.tsx
    ├── AnalyzePage.tsx
    └── HistoryPage.tsx
```

---

## 7. แผนการพัฒนา (Development Roadmap)

* **Phase 1: Core Gameplay (MVP)**
  * ตั้งค่าโปรเจกต์ Vite + React + Tailwind CSS
  * เชื่อมต่อ `chess.js` กับ `react-chessboard` ให้เดินหมากได้ถูกกติกา
  * เชื่อมต่อ Stockfish Web Worker ให้เล่นกับบอทและปรับระดับความยากได้
* **Phase 2: Analysis Mode**
  * สร้างหน้า Analyze พร้อมปุ่มเลื่อนตาเดิน (First, Prev, Next, Last)
  * ทำ Eval Bar และลูกศรชี้ Best Move แบบ Real-time
  * ทำระบบวิเคราะห์ทั้งเกม (Full Game Review) พร้อมกราฟและ Move Classification
* **Phase 3: Import & External APIs**
  * เพิ่มหน้าต่าง Import PGN / FEN
  * เชื่อมต่อ Chess.com และ Lichess Public API
* **Phase 4: Polish & Persistence**
  * เพิ่มเสียงประกอบ, แอนิเมชัน, และระบบบันทึกประวัติเกมลง IndexedDB
  * ปรับแต่ง Responsive สำหรับมือถือและ Deploy ขึ้น Vercel / Netlify
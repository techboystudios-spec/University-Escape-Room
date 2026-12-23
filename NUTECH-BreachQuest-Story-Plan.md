# NUTECH BreachQuest: The Missing Paper
## Cybersecurity Escape Room — Narrative & Game Design Plan

**Course:** CS290 Information Security (Fall 2026)  
**Institution:** National University of Technology (NUTECH)  
**Format:** 3D first-person campus escape room (web-based, Three.js) — playable in a live lab demo  
**Estimated play time:** 10–15 minutes (hard 15:00 countdown)  
**Title:** *NUTECH BreachQuest: The Missing Paper*

---

## 1. Opening Hook & Incident Briefing

### Setting
National University of Technology (NUTECH) campus, **02:00 AM**, the night before the CS290 Information Security final exam. The campus is dark, buildings are on after-hours lockdown, and the only glow comes from lab terminals and emergency corridor lights. A routine integrity check on the Department of Computer Science exam server has tripped a silent alarm.

### The Incident (Opening Hook)
At 01:58 AM, the NUTECH SOC (Security Operations Center) dashboard flags an anomalous login to the restricted exam repository. The account **`cs_student_26`** — a registered CS290 student — accessed `/secure/exams/CS290_Final.pdf`, copied it to a staging folder, and initiated an outbound transfer. Two minutes later, an automated campus intrusion alert fires. Academic buildings auto-lock. The transfer is still queued.

But something doesn't add up: `cs_student_26` swears they were asleep. Their last legitimate campus login was 6:12 PM. Someone either used them — or is using them as cover.

### Suspect
- **Flagged account:** `cs_student_26` (student account, CS290 enrolled)
- **Apparent action:** Unauthorized access to restricted exam folder; attempted exfiltration of `CS290_Final.pdf`
- **Complication (the twist seed):** Access originated from a shared campus workstation, not the student's personal device. The trail is real — but the identity behind it may not be.

### Stakes (15-Minute Countdown)
A 15:00 timer starts at mission launch. When it hits **00:00**:
- the queued upload publishes `CS290_Final.pdf` to the public campus portal **OR**
- a hidden wiper script executes, permanently erasing the original paper from the server.

Either outcome invalidates the exam and triggers a campus-wide academic integrity crisis. The player must secure the original paper *and* identify what really happened before time expires.

### Player Role
**Student Cyber-Forensics Lead, NUTECH Incident Response Team (IRT).**  
You are the on-call student responder for CS290's security lab drill-turned-real. Equipped with a campus navigation HUD, a forensic terminal, and your InfoSec training, you must follow the digital trail across campus, collect evidence, solve security challenges, and stop the breach at its source.

### Core Premise & Suspense Twist
> **The Twist (revealed mid-game):** The student didn't just steal the paper. Evidence shows `cs_student_26` was hit by a spear-phishing email that harvested their credentials. But the deeper truth is worse: the real culprit — an unknown insider using the hijacked account — planted a **hidden wiper script** alongside the exfiltration job. Stealing the paper was the distraction; destroying the only verified original was the real attack. The player must stop the active leak *and* preserve/verify the original before the wiper finishes.

*(Alternate framing supported by evidence trail: the student appears guilty until Stage 3 proves the file was tampered to frame them — both readings keep the same gameplay stakes and "catch the real culprit" objective.)*

---

## 2. 5-Stage Campus Storyline Arc (Interconnected Clues)

Each stage maps to a **real 3D campus location** (existing in-game building), one **CS290 concept**, a puzzle, and a clue that points to the next building. Clues are designed to fit inside a web-game modal (short, scannable, in-universe).

---

### Stage 1 — Fountain Block (Faculty Block / Admin Wing)
**Map location:** `build1` — Fountain Block (start checkpoint)  
**InfoSec concept:** **CIA Triad & Spear-Phishing (Social Engineering)**

#### Suspenseful Narrative Intro (on arrival)
The Fountain Block is supposed to be empty. A security terminal near the entrance is still logged in — session unlocked, screen glowing. A printed "URGENT: IT Password Reset" notice sits on the desk, but the NUTECH IT logo is slightly misaligned and the sender address isn't an `@nutech.edu.pk` domain. Someone took the bait here.

#### In-Universe Clue / Terminal Flavor Text
```
[NUTECH MAIL GATEWAY — QUARANTINED MESSAGE #4412]
From:    it-support@nutech-secure-login.com        <-- SPOOFED
To:      cs_student_26@nutech.edu.pk
Time:    23:41:07  (night before exam)
Subject: URGENT: CS290 Portal Lock — Verify Now

"Dear Student, your exam portal access will be suspended in 10 minutes.
Click below and re-enter your credentials to keep your account active."
Link: hxxp://nutech-portal.verify-reset[.]com/login

[SECURITY NOTE] Credentials entered: YES (23:42:19)
[SECURITY NOTE] Session token harvested. New login from LAB-PC-07 at 01:58:03.
```

#### Puzzle (player action)
Identify the attack and the security principle violated. Player must:
1. Flag the email as **spear-phishing** (spoofed domain + urgency + credential harvest).
2. Answer the CIA Triad check: *Which pillar was broken first when credentials were stolen?* → **Confidentiality** (unauthorized disclosure of credentials/data). *(Follow-up: the forged paper threatens Integrity; the wiper threatens Availability.)*

**Modal prompt (concise):**  
> "The login was stolen. Before we chase the thief — confirm the breach: What attack is this, and which CIA pillar was compromised first? (C / I / A)"

#### What Solving Reveals / Next Location
The phishing email metadata shows the harvested credentials were first used on **`LAB-PC-07`**, but a sticky note on the terminal reads: *"draft moved to library desk — pwd hint: shift the note +3"*. The attacker printed something in the General Library before heading to the labs.  
**→ Clue unlocked:** A Caesar-cipher note fragment + pointer to **General Library**.

---

### Stage 2 — General Library
**Map location:** `build2` — General Library  
**InfoSec concept:** **Cryptography (Classical Cipher — Caesar Cipher, shift +3)**

#### Suspenseful Narrative Intro (on arrival)
The library is silent except for a humming printer that finished a job at 00:17 AM. One study carrel is still lit. On the desk: a crumpled printout of an exam-cover draft and a handwritten note with scrambled text — clearly meant to be unreadable at a glance. The thief left in a hurry.

#### In-Universe Clue / Terminal Flavor Text
```
[RECOVERED NOTE — handwritten, found at Study Carrel B-4]
"server room pwd hint (don't forget):  QXWHFK"
"deliver to lab pc before 2am — J"

[PRINTER LOG — 00:17:11]
Document: "CS290_cover_draft.txt"  |  User: cs_student_26  |  Status: PRINTED
```

#### Puzzle (player action)
Decrypt the Caesar cipher (shift **+3**, A→D encryption means decrypt by shifting back 3).  
- Ciphertext: `QXWHFK`
- Decryption: Q→N, X→U, W→T, H→E, F→C, K→H → **`NUTECH`**

**Modal prompt (concise):**  
> "The note is encrypted with a Caesar cipher (shift +3). Decrypt `QXWHFK` to reveal the access keyword."

**Answer:** `NUTECH`

#### What Solving Reveals / Next Location
The decrypted keyword unlocks a library terminal session. The session history shows the attacker downloaded **two copies** of `CS290_Final.pdf` from the server cache and ran a hash check — then opened one in an editor. A file-sync alert points to the **E-Library** digital lab where the modified copy was uploaded.  
**→ Clue unlocked:** "Two versions of the exam file exist. One hash doesn't match." Pointer to **E-Library**.

---

### Stage 3 — E-Library (Digital Library / IT Resource Center)
**Map location:** `build9` — E-Library  
**InfoSec concept:** **Hashing & Message Integrity (SHA-256 prefix verification)**

#### Suspenseful Narrative Intro (on arrival)
The E-Library's digital lab has one active workstation. A file-transfer window is frozen mid-sync. Two PDFs sit side by side with identical names and timestamps only seconds apart — but their sizes differ by a few kilobytes. Someone swapped a file and hoped no one would notice.

#### In-Universe Clue / Terminal Flavor Text
```
[NUTECH FILE INTEGRITY MONITOR — ALERT]
Directory: /secure/exams/

FILE A: CS290_Final.pdf  (ORIGINAL — Registrar signed)
  SHA-256: a3f1 9c7b 2d4e 8a10 ...  (prefix: a3f19c7b)
  Size: 214 KB  |  Modified: 2026-12-07 16:30:00  |  Owner: registrar_office

FILE B: CS290_Final.pdf  (STAGED COPY — found in /tmp/upload/)
  SHA-256: e9b2 44d0 1f8c 77a3 ...  (prefix: e9b244d0)
  Size: 219 KB  |  Modified: 2026-12-08 00:22:14  |  Owner: cs_student_26

[NOTE] File B content diff: 3 questions replaced; embedded footer: "recovered_by_J"
```

#### Puzzle (player action)
Verify integrity by comparing SHA-256 prefixes. Player must identify which file is the untampered original and which is the forged copy.
- Original (trusted) prefix: **`a3f1`**
- Tampered copy prefix: **`e9b2`** (mismatch)

**Modal prompt (concise):**  
> "Two exam PDFs exist. The registrar's signed original has SHA-256 prefix `a3f1`. The staged copy has prefix `e9b2`. Which file is safe to trust — and what does the mismatch prove?"

**Answer:** Trust File A (`a3f1`). The mismatch proves File B was altered (integrity violated); same name/metadata is not proof of authenticity.

#### What Solving Reveals / Next Location (MID-GAME TWIST TRIGGER)
Opening the diff reveals the planted footer `"recovered_by_J"` and an embedded script reference: `wipe_original.sh --delay 900`. This is the twist:

- `cs_student_26`'s account was **hijacked** (phishing, Stage 1). The student didn't forge the paper.
- The real culprit planted a fake version to frame the student **and** scheduled a wiper to destroy the original.
- The access-log trace shows the file was pushed from **Science Lab 1 (LAB-PC-07)** using a bypassed login.

**→ TWIST ALERT fires (see Section 3). Clue unlocked:** SQL/login-bypass evidence on **LAB-PC-07** in **Science Lab 1**.

---

### Stage 4 — Science Lab 1 (Computer / Network Lab)
**Map location:** `build11` — Science Lab 1  
**InfoSec concept:** **Database Security & SQL Injection (`' OR '1'='1`)**

#### Suspenseful Narrative Intro (on arrival)
Science Lab 1 is cold and half-lit. LAB-PC-07 is the only machine awake, fan spinning loudly. The exam-archive login page is on screen, showing "ACCESS GRANTED" — but no valid user is logged in. The authentication log is a mess of malformed input. Someone didn't guess the password; they broke the query.

#### In-Universe Clue / Terminal Flavor Text
```
[LAB-PC-07 — EXAM ARCHIVE AUTH LOG]
01:57:44  LOGIN ATTEMPT  user="admin"  pass="admin123"         -> FAIL
01:57:51  LOGIN ATTEMPT  user="admin"  pass="nutech2026"        -> FAIL
01:58:02  LOGIN ATTEMPT  user="admin"  pass="' OR '1'='1"       -> SUCCESS  (!)
01:58:03  SESSION OPEN   user="admin" (privileged)  source=LAB-PC-07
01:58:09  ACTION         copied /secure/exams/CS290_Final.pdf -> /tmp/upload/
01:58:15  ACTION         uploaded wipe_original.sh  (scheduled +900s)

[QUERY RECONSTRUCTED]
SELECT * FROM users WHERE user='admin' AND pass='' OR '1'='1';
-- The OR '1'='1' condition is always TRUE, bypassing authentication.
```

#### Puzzle (player action)
Identify the attack payload and explain why it worked. Player selects/completes the malicious input.

**Modal prompt (concise):**  
> "The archive login was bypassed without a real password. Enter/identify the payload that forced the query to return TRUE: `admin' ___`"

**Answer:** `' OR '1'='1` (or equivalent always-true SQL injection).  
**Learning point (shown on solve):** Unsanitized input lets attackers alter query logic. Defenses: prepared statements/parameterized queries, input validation, least-privilege DB accounts, WAF/log monitoring.

#### What Solving Reveals / Next Location
The lab PC's command history shows the final step: the attacker scheduled an outbound upload from the **Department of Computer Science & Cybersecurity server room** over an unsecured/exposed channel to an external drop point. The live transfer is still running.  
**→ Clue unlocked:** Active exfiltration endpoint + process ID. Final stop: **Dept. of Computer Science & Cybersecurity (Server Room)**.

---

### Stage 5 — Department of Computer Science & Cybersecurity (Server Room)
**Map location:** `build15` — Department of Computer Science, Informatics and Cybersecurity  
**InfoSec concept:** **Network Security (HTTPS / Port 443 kill switch, secure transport & containment)**

#### Suspenseful Narrative Intro (on arrival)
The server room is loud with fans and alarm beeps. The main console shows a live outbound connection: the tampered exam package is being uploaded, chunk by chunk. A countdown on the transfer panel mirrors your mission timer. This is the source. You can see the attacker's session — still active, still pushing data.

#### In-Universe Clue / Terminal Flavor Text
```
[NUTECH SERVER ROOM — LIVE NETWORK MONITOR]
ALERT: UNAUTHORIZED OUTBOUND TRANSFER IN PROGRESS

Process:  exam_sync.exe (spoofed name)
Source:   10.10.20.45 (CS-EXAM-SRV)
Dest:     185.73.██.██ : 443
Protocol: HTTPS (TLS 1.2) — encrypted payload, port 443 OPEN
Status:   UPLOADING  CS290_Final_package.zip  ...  85%  (2:00 remaining)
Wiper:    wipe_original.sh  ETA 00:58

[AVAILABLE ACTIONS]
(1) Block outbound PORT 443 on firewall rule #CS-EXAM-SRV-OUT
(2) Disable campus Wi-Fi only
(3) Delete local log files
(4) Reboot printer queue

Select the correct containment action to cut the active exfiltration channel.
```

#### Puzzle (player action)
Choose the correct network containment action: **block the outbound HTTPS connection on Port 443** for the compromised server (firewall egress rule / kill switch). 

**Modal prompt (concise):**  
> "The leak is live over HTTPS. Pick the kill switch that stops THIS exfiltration NOW without destroying forensic evidence."

**Answer:** Option (1) — Block outbound **Port 443** (HTTPS) on the compromised server's egress/firewall rule.  
**Why others fail:** (2) Wi-Fi doesn't stop a wired server; (3) destroys evidence (anti-forensics, harms IR); (4) irrelevant.  
**Learning point:** HTTPS uses TCP port 443 for encrypted web traffic; attackers also use it to blend in. Containment requires precise egress control + preserving logs for forensics.

#### What Solving Reveals / Next Location
The outbound channel drops. The wiper process is killed. The original `CS290_Final.pdf` (hash `a3f1...`) is quarantined and verified intact. Server logs preserve the attacker's session chain (phished creds → SQLi → staged upload). The flagged `cs_student_26` account is cleared of malicious intent; the case is escalated to NUTECH administration with evidence.  
**→ Mission complete: Paper Secured / Case Closed.**

---

## 3. Suspenseful In-Game Alerts & Dialogue

All alerts are written to fit a small web-game modal/toast (2–4 short lines, high readability).

### 3.1 Mission Start Alert (02:00 AM Intrusion Detected)
```
[ NUTECH SOC — PRIORITY ALERT ]  02:00:00 AM
INTRUSION DETECTED: Unauthorized access to /secure/exams/CS290_Final.pdf
Flagged account: cs_student_26  |  Source: LAB-PC-07  |  Status: EXFIL IN PROGRESS

You are IRT Lead. You have 15:00 to secure the exam paper before it leaks.
Start at FOUNTAIN BLOCK — the breach began with a login.
```

### 3.2 Mid-Game Twist Alert (~07:30 Remaining)
*Trigger: after Stage 3 (hash mismatch) is solved.*
```
[ IRT UPDATE — EVIDENCE CONFLICT ]  07:30 remaining
Integrity check: staged exam file is FORGED (SHA-256 mismatch).
Embedded trace: "recovered_by_J" + wipe_original.sh scheduled.

TWIST: cs_student_26 was likely HIJACKED. The real culprit planted the fake paper,
framed the student, and is STILL running the leak. Move — Science Lab 1, NOW.
```

### 3.3 Final Warning Alert (2:00 Remaining)
*Trigger: timer reaches 02:00.*
```
[ CRITICAL — FINAL WARNING ]  02:00 remaining
Outbound upload: 85% COMPLETE  |  Destination: 185.73.██.██:443
Wiper ETA: 00:58

The original CS290 paper is seconds from exposure/destruction.
Get to the CS & Cybersecurity server room. CUT THE CHANNEL.
```

### 3.4 Victory Debrief (Paper Secured / Case Closed)
*Trigger: Stage 5 solved before timer ends.*
```
[ MISSION COMPLETE — PAPER SECURED ]  Case Closed
✔ Outbound Port 443 exfiltration BLOCKED. Wiper terminated.
✔ Original CS290_Final.pdf verified intact (SHA-256: a3f1... MATCH).
✔ Evidence preserved: phishing lure, SQLi payload, forged file, session logs.

cs_student_26 cleared — account was hijacked via spear-phishing.
Real culprit trail escalated to NUTECH Admin with full forensic log.

CIA Triad restored: Confidentiality protected. Integrity verified. Availability preserved.
```

### 3.5 Failure Message (Timer Hits 00:00 — Paper Leaked)
*Trigger: countdown reaches 00:00 before Stage 5 completion.*
```
[ BREACH FAILED — 00:00 ]  EXAM COMPROMISED
The upload completed. CS290_Final.pdf has been leaked to the campus portal.
The wiper executed. The verified original is gone.

Incident report: containment failed. CS290 final exam invalidated.
Debrief: review the CIA Triad — one missed control can collapse all three.
[ Retry Mission ]
```

---

## 4. Escape Room Flow Summary

### Text / ASCII Flowchart

```
                        ┌──────────────────────────────────────┐
                        │              START                   │
                        │  02:00 AM — NUTECH SOC ALERT         │
                        │  "cs_student_26" flagged; 15:00 timer│
                        │  Role: Student Cyber-Forensics Lead  │
                        └──────────────────┬───────────────────┘
                                           │
                                           ▼
              ┌────────────────────────────────────────────────────────┐
              │ STAGE 1 — FOUNTAIN BLOCK                               │
              │ Concept: CIA Triad & Spear-Phishing                    │
              │ Clue: Spoofed "IT reset" email harvests credentials    │
              │ Solve: Identify phishing + CIA pillar (Confidentiality)│
              └──────────────────────┬─────────────────────────────────┘
                                     │  clue: cipher note + "library desk"
                                     ▼
              ┌────────────────────────────────────────────────────────┐
              │ STAGE 2 — GENERAL LIBRARY                              │
              │ Concept: Cryptography (Caesar Cipher, shift +3)        │
              │ Clue: Handwritten note "QXWHFK" on study carrel        │
              │ Solve: Decrypt QXWHFK → NUTECH                         │
              └──────────────────────┬─────────────────────────────────┘
                                     │  clue: "two PDF versions, hash mismatch"
                                     ▼
              ┌────────────────────────────────────────────────────────┐
              │ STAGE 3 — E-LIBRARY (Digital Lab)                     │
              │ Concept: Hashing & Message Integrity (SHA-256)         │
              │ Clue: Original a3f1... vs tampered e9b2...             │
              │ Solve: Verify hash prefix → forged file confirmed      │
              └──────────────────────┬─────────────────────────────────┘
                                     │
                         *** MID-GAME TWIST (~07:30) ***
                         Account hijacked. Student framed.
                         Real culprit planted wiper + live leak.
                         Trace leads to LAB-PC-07.
                                     │
                                     ▼
              ┌────────────────────────────────────────────────────────┐
              │ STAGE 4 — SCIENCE LAB 1 (LAB-PC-07)                    │
              │ Concept: Database Security & SQL Injection             │
              │ Clue: Auth log shows bypass on exam archive login      │
              │ Solve: Identify payload  ' OR '1'='1                   │
              └──────────────────────┬─────────────────────────────────┘
                                     │  clue: live upload from CS server, port 443
                                     ▼
              ┌────────────────────────────────────────────────────────┐
              │ STAGE 5 — DEPT. OF CS & CYBERSECURITY (Server Room)    │
              │ Concept: Network Security (HTTPS / Port 443 kill sw.)  │
              │ Clue: Live exfiltration to 185.73.██.██:443 @ 85%      │
              │ Solve: Block outbound Port 443 (egress firewall rule)  │
              └──────────────────────┬─────────────────────────────────┘
                                     │
                    ┌────────────────┴────────────────┐
                    │                                 │
                    ▼                                 ▼
     ┌───────────────────────────┐      ┌────────────────────────────┐
     │   PAPER SECURED / CASE    │      │   FAILURE — 00:00           │
     │        CLOSED             │      │   EXAM LEAKED / WIPED       │
     │  Leak blocked, wiper dead │      │   CS290 final invalidated   │
     │  Original verified (SHA)  │      │   "Review the CIA Triad"    │
     │  Student cleared          │      │        [ Retry ]            │
     │  Culprit trail preserved  │      └────────────────────────────┘
     └───────────────────────────┘
```

### Stage-to-Location / Mechanic Mapping (for implementation)

| Stage | Campus Location (in-game) | Building ID | CS290 Concept | Puzzle Answer / Key | Unlocks |
|---:|---|---|---|---|---|
| 1 | Fountain Block | `build1` | CIA Triad & Spear-Phishing | Phishing + Confidentiality breached first | Caesar note → Library |
| 2 | General Library | `build2` | Cryptography (Caesar +3) | `QXWHFK` → `NUTECH` | Two-file/hash alert → E-Library |
| 3 | E-Library | `build9` | Hashing & Integrity (SHA-256) | `a3f1` = original, `e9b2` = tampered | **TWIST** + SQLi trace → Sci Lab 1 |
| 4 | Science Lab 1 | `build11` | DB Security & SQL Injection | `' OR '1'='1` | Live exfil endpoint → Dept. CS |
| 5 | Dept. of CS & Cybersecurity | `build15` | Network Security (HTTPS 443) | Block outbound Port 443 (egress rule) | Win / debrief |

### Suggested In-Game HUD Elements (concise)
- **Timer:** `15:00` countdown (red under 02:00).
- **Objective tracker:** `Keys Secured: 0/5` + current objective text.
- **Evidence board (optional modal):** lists collected clues (phishing email, cipher note, hash report, SQL log, firewall console).
- **Score (for debrief):** time remaining + hints used + wrong attempts (maps to existing `#winScreen` / `#winScore` / `#winText`).

---

## 5. Design Notes (Realism & Demo Fit)

- **Realistic but safe:** All attacks are simulated/fictional (no real exploits, no real malware). Payloads shown are classic textbook examples used in CS290.
- **CIA Triad throughline:** Stage 1 = Confidentiality breach, Stage 3 = Integrity violation, Stage 5/wiper = Availability threat; debrief explicitly restores all three.
- **Pedagogical value:** Each solved puzzle states *what happened* + *why it works* + *one real defense*.
- **Modal-friendly:** Each clue/puzzle fits in ~6–10 lines; no scrolling walls of text during live demo.
- **Tone:** tense campus thriller, grounded in plausible student-lab scenarios (shared PC, spoofed email, weak archive login, exposed egress rule) — no sci-fi.

---

*Document prepared for: NUTECH CS290 Information Security (Fall 2026) — BreachQuest: The Missing Paper (3D Escape Room).*

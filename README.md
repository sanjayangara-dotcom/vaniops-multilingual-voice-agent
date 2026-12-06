# VaniOps — Multilingual Voice Counter & Field Ledger Agent

**Team:** VaniLedger AI  
**Team Leader:** Vijaya Sanjay Angara  
**Track:** Customer & Frontline Voice Agents  

VaniOps is a voice-first retail counter, pharmacy, and field-delivery ledger platform built with **Google Gemini Live**, grounded catalog/credit rules, and **Google Cloud**. It enables Indian kirana stores, pharmacies, and field agents to record sales, credit (*Khata*), inventory changes, and customer onboarding using natural, code-switched **Telugu, Hindi, and English** speech.

## Key Capabilities

- **Real-Time Multilingual Voice & Command Console:** Bidirectional live voice with barge-in/mid-session edits (e.g., *"make that 3 strips instead of 2"*), code-switched Telugu/Hindi/English commands, 1-click **Undo Last Action**, and a toggle between **Retail / Pharmacy Counter Mode** and **Field Delivery Agent Mode**.
- **Grounded Inventory & SKU Management:** Pre-loaded pharmacy and kirana catalog (strips, bags, packets, pouches), adding new SKUs by UI or voice, custom restock quantity editing, and automatic low-stock reorder alerts.
- **Customer Khata, Unique IDs & Voice Onboarding:** Immutable searchable IDs (`CUST-100`, `CUST-101`, `CUST-102`, `CUST-103`, `CUST-104+`), manual and voice-translated customer onboarding, credit limit and pending due controls, and multilingual WhatsApp UPI reminders.
- **Itemized Multi-Product Billing:** Line-item checkout supporting mixed **Paid Now (Cash/UPI)** and **Not Paid (Khata)** splits in a single bill while enforcing credit limits on unpaid amounts.
- **Guardrails, Shop Profile & Excel Audit Trail:** Credit limit guardrails with voice/banner alerts and explicit owner override, customizable shop/UPI profile, live AI tool inspection log, and a downloadable **3-sheet Excel audit workbook (`.xlsx`)** (*Audit History*, *Customers and Dues*, and *Inventory Catalog*).

## Architecture & Tech Stack

- **Voice & Reasoning:** Google Gemini Live API, Gemini 2.5 Pro / Flash, and enterprise knowledge grounding over SKU catalogs, pricing, customer balances, and store thresholds.
- **Runtime & Cloud:** Vertex AI Agent Engine, Google Cloud Run, Cloud SQL / Firestore, and Google AI Studio / React frontend.
- **Guardrails & Audit:** Deterministic tool calling with idempotency checks, owner override approvals, 1-tap rollback, and 3-sheet `.xlsx` audit export.

## Setup & Local Run

1. Clone the repository and install dependencies:
   ```bash
   npm install

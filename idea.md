# Expense Tracker: The Idea

## 1. What is this app?
An app to record and track company expenses. You take a photo of a bill, the app reads it and fills in the details, the right person checks it, and it becomes a permanent record.

- Works on Android, iPhone and computers
- Currency: Indian Rupees (INR)
- For one company with one director (more directors can be added later)
- No reimbursements, and no separate "personal" and "company" expenses

## 2. Who uses it?

| Role | How many | What they can do |
|---|---|---|
| Director | 1 | Submit bills, see own bill status, view dashboard, download |
| Financial manager | 1 only | Add records directly, approve or reject, view dashboard, download, delete |
| Financial assistant | 1 or more | Submit bills (manager approves), review the director's bills |

The assistant cannot see the dashboard or download records.

## 3. Workflows

### 3.1 Director

```mermaid
flowchart TD
    A["Take photo or upload bill"] --> B["App fills all fields it can from the bill"]
    B --> C["Director is shown only the category suggestions"]
    C --> D["Pick a category or type one, add notes, submit"]
    N["No bill: enter amount, category and notes"] --> E
    D --> E["Pending: manager or assistant reviews all fields"]
    E -->|Approve, with edits if needed| F["Permanent record, shown in dashboard"]
    E -->|Send back with reason| G["Director fixes photo or notes"]
    G --> D
    E -->|Reject permanently with reason| H["Closed"]
```

Example: for a movie ticket, the app suggests "Entertainment". The director picks it and writes "Went to Doomsday movie with family".

Whoever acts first, manager or assistant, decides. The other sees "Already handled by [name]".

### 3.2 Financial manager: own bills

```mermaid
flowchart TD
    A["Take photo or upload bill"] --> B["App reads bill and suggests details"]
    B --> C["Check, edit and add notes"]
    C --> D["Save"]
    D --> E["Permanent record, shown in dashboard"]
```

No approval is needed.

### 3.3 Financial assistant: own bills

```mermaid
flowchart TD
    A["Take photo or upload bill"] --> B["App reads bill and suggests details"]
    B --> C["Check, add notes and submit"]
    C --> D["Pending: manager reviews"]
    D -->|Approve| E["Permanent record, shown in dashboard"]
    D -->|Send back with reason| F["Assistant corrects or re-uploads"]
    F --> C
    D -->|Reject permanently with reason| G["Closed"]
```

### 3.4 Reviewing a bill

```mermaid
flowchart TD
    A["Open pending bill"] --> B["Compare details with the bill"]
    B --> C{"Is it correct?"}
    C -->|Yes, or after small edits| D["Approve"]
    C -->|Fixable problem| E["Send back with reason"]
    C -->|Should not be recorded| F["Reject permanently with reason"]
```

## 4. When can a bill be rejected?

| Problem | Action |
|---|---|
| Blurry or cropped photo | Send back |
| Notes are unclear | Send back |
| Same bill already submitted (for example, within the same period) | Reject permanently |

A reason is always required. If a value such as the amount or date is wrong, the reviewer corrects it and approves. For now the reviewer spots duplicates; automatic warnings come later.

## 5. What we record

**The app fills in as many fields as it can from the uploaded bill.** The submitter adds the category and notes. The reviewer then checks every field and corrects any that are wrong or missing.

| Field | Filled by | Reviewer |
|---|---|---|
| Bill date | App, from the bill | Checks and edits |
| Vendor name (hotel, theatre, shop) | App, from the bill | Checks and edits |
| Total amount | App, from the bill | Checks and edits |
| Category | App suggests, submitter picks or types | Checks and edits |
| Notes | Submitter | Checks and edits |
| Bill file | Submitter uploads | Views |

**What the director sees:** only the category suggestions and the notes box. The other fields are still filled by the app and saved with his submission, ready for the reviewer.

**Assistant and manager:** they see and can edit all fields when submitting their own bills.

**Reviewing:** if all fields are correct, the reviewer approves. If not, the reviewer corrects them first and then approves. It then becomes a permanent record.

**No bill (for example, a cash auto fare):** the director enters amount, category and notes, saying why there is no bill. The reviewer fills the other fields. Assistants and the manager fill all fields and give the reason.

**Added automatically:** status, who submitted, who reviewed, when, and any rejection reason.

**Categories:** Food, Travel, Transport, Rent, Entertainment, Vehicle maintenance, EMI, Other. New ones can be typed in.

**Statuses:** Draft, Pending, Approved, Sent back, Rejected, Deleted.

## 6. Dashboard and downloads
For the director and manager only.

- Total spend, monthly trend and spend by category
- Number of pending bills
- Only approved records are counted
- Download for a month or a custom date range, as Excel or CSV, with bill files if wanted

## 7. Safety rules
- Only invited people can log in, with email and password or Google
- Only the manager can delete an approved record
- A deleted record is hidden, but we keep who deleted it, when and why
- Every edit, approval and rejection is logged
- Bill files are private

## 8. Technology

| Need | What we use |
|---|---|
| App (screens and server) | Next.js, as a PWA (installable web app) |
| Database | PostgreSQL on Railway |
| Hosting | Railway Hobby |
| Bill files | Cloudflare R2 |
| Login | Auth.js (email and password, Google) |
| Bill reading | Google Gemini API, paid tier, starting with Gemini 3.5 Flash-Lite (DOC files are converted first) |

```mermaid
flowchart LR
    U["Phone or computer"] --> A["Next.js app on Railway"]
    A --> D[("PostgreSQL on Railway")]
    A --> F["Cloudflare R2: bill files"]
    A --> R["Gemini API: reads bills"]
```

**Cost:** about $5 to $10 a month for hosting and storage (an estimate). Bill reading is charged separately, based on use.

**Backups:**
- Turn on database backups in Railway before entering real data, and test a restore
- Copy the bill files to a second place regularly, because database backups do not include them

## 9. Build order
1. Login and roles
2. Upload and manual entry
3. Automatic bill reading
4. Approval and rejection
5. Dashboard and downloads

## 10. Later, if needed
- Director as backup approver
- Automatic monthly entries for rent and EMI
- Notifications
- Duplicate bill warnings
- More fields (bill number, tax details, project)
- Multiple directors

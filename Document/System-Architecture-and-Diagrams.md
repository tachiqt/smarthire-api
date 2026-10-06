# SmartHire Hub — System Architecture, Data Flows, and Database Schema

**Project:** SmartHire Hub  
**Developer documentation figures:** Complete system view for architecture, runtime, roles, authentication, major data flows, API map, and MongoDB schema.

---

### Figure 1. System architecture (context)

**Figure 1.** Overall SmartHire Hub system: users reach the Next.js client; the Express API connects MongoDB Atlas, Cloudflare R2, OpenAI, email (Resend or SMTP), and optional Redis. ngrok exposes the client publicly.

```mermaid
flowchart LR
  Users[Users_Browser] --> Next["Next.js_Client_Port_3000"]
  Ngrok["ngrok_Public_URL"] -.-> Next
  Next -->|"REST_/api_and_/uploads"| API["Express_API_Port_5000"]
  API --> Atlas[(MongoDB_Atlas)]
  API --> R2[(Cloudflare_R2)]
  API --> OpenAI[OpenAI_LLM]
  API --> Mail[Resend_or_SMTP]
  API -.-> Redis[(Redis_optional)]
```

---

### Figure 2. Local and public runtime deployment

**Figure 2.** How the stack runs locally, through ngrok for demos, and optionally on Render/Docker for cloud hosting.

```mermaid
flowchart TB
  subgraph Local["Local_Development"]
    FE["Frontend_localhost_3000"]
    BE["Backend_localhost_5000"]
    FE --> BE
  end
  subgraph PublicDemo["Public_Demo"]
    Tunnel["ngrok_darn-rerun-scooter.ngrok-free.dev"]
    Tunnel --> FE
  end
  subgraph CloudOptional["Cloud_Optional"]
    RenderWeb["Render_Docker_Web"]
    RenderAPI["Render_Docker_API"]
    RenderWeb --> RenderAPI
    RenderAPI --> AtlasCloud[(MongoDB_Atlas)]
    RenderAPI --> R2Cloud[(Cloudflare_R2)]
  end
  BE --> AtlasCloud
  BE --> R2Cloud
```

---

### Figure 3. Technology stack layers

**Figure 3.** Layered technology stack from presentation through API, data stores, and external AI/email services.

```mermaid
flowchart TB
  subgraph Presentation["Presentation_Layer"]
    NextUI["Next.js_15_React_Dashboards"]
  end
  subgraph Application["Application_Layer"]
    Express["Express_REST_API"]
    Services["Services_Ranking_Matching_ATS_Analytics_Email"]
    Express --> Services
  end
  subgraph Data["Data_Layer"]
    Mongo[(MongoDB_Atlas_Mongoose)]
    R2[(Cloudflare_R2_Files)]
    RedisOpt[(Redis_RateLimit_Optional)]
  end
  subgraph External["External_Services"]
    OpenAI["OpenAI_API"]
    Email["Resend_or_SMTP"]
  end
  NextUI --> Express
  Services --> Mongo
  Services --> R2
  Services --> OpenAI
  Services --> Email
  Express -.-> RedisOpt
```

---

### Figure 4. User roles and dashboard modules

**Figure 4.** Three roles—Applicant, Employer, and Admin—and the main modules each role uses in the dashboard.

```mermaid
flowchart TB
  Roles[SmartHire_Hub_Users] --> Applicant
  Roles --> Employer
  Roles --> Admin
  Applicant --> A1[Jobs]
  Applicant --> A2[Companies]
  Applicant --> A3[Applications]
  Applicant --> A4[Recommendations]
  Applicant --> A5[Career_Path]
  Applicant --> A6[Success_Prediction]
  Applicant --> A7[Profile_Documents_Messages]
  Employer --> E1[My_Jobs]
  Employer --> E2[Post_Job]
  Employer --> E3[Applications]
  Employer --> E4[Applicant_Ranking]
  Employer --> E5[Company_Profile]
  Admin --> D1[Jobs]
  Admin --> D2[Applicants]
  Admin --> D3[Companies]
  Admin --> D4[Ranking]
  Admin --> D5[Reports_Analytics]
  Admin --> D6[Email_Campaigns]
  Admin --> D7[Banners]
```

---

### Figure 5. Authentication and JWT access control

**Figure 5.** Registration, email verification, login, JWT issuance, and Bearer-token authorization on protected API routes.

```mermaid
sequenceDiagram
  participant U as User
  participant C as Next.js_Client
  participant A as Express_API
  participant DB as MongoDB
  participant M as Email_Service
  U->>C: Submit_register
  C->>A: POST_/api/auth/register
  A->>DB: Create_User_hashed_password
  A->>M: Send_verification_email
  U->>C: Open_verify_link
  C->>A: Verify_token
  A->>DB: Set_isVerified
  U->>C: Submit_login
  C->>A: POST_/api/auth/login
  A->>DB: Validate_credentials
  A-->>C: JWT_userId_role_24h
  C->>C: Store_token_localStorage_cookie
  C->>A: API_call_Authorization_Bearer
  A->>A: auth_middleware_authorize_roles
  A-->>C: Protected_response
```

---

### Figure 6. Resume upload and ATS processing data flow

**Figure 6.** Applicant uploads a resume; the API stores the file (R2 or local), runs ATS parsing with OpenAI, saves Document and Resume records, and can update the user profile for matching.

```mermaid
sequenceDiagram
  participant U as Applicant
  participant C as Client
  participant A as Document_Routes
  participant R2 as R2_or_Local
  participant ATS as resumeAts_service
  participant LLM as OpenAI
  participant DB as MongoDB
  U->>C: Upload_resume_PDF_DOCX
  C->>A: POST_/api/documents
  A->>R2: Persist_file
  A->>DB: Save_Document
  A->>ATS: queueResumeProcessing
  ATS->>ATS: Extract_text
  ATS->>LLM: Parse_and_ATS_JSON
  LLM-->>ATS: Structured_resume
  ATS->>DB: Update_Document_parsedData
  ATS->>DB: Upsert_Resume_resumeData
  ATS->>DB: Optional_map_to_User_profile
  ATS->>ATS: Invalidate_recommendation_cache
```

---

### Figure 7. Job application and auto-ranking data flow

**Figure 7.** Applicant applies to a job with resume or PDS; an Application is created and applicant ranking is calculated for that job.

```mermaid
sequenceDiagram
  participant U as Applicant
  participant C as Client
  participant A as Application_Routes
  participant DB as MongoDB
  participant Rank as ApplicantRanking
  U->>C: Apply_to_job
  C->>A: POST_/api/applications
  A->>DB: Validate_Job_and_Documents
  A->>DB: Create_Application_status_applied
  A->>DB: Increment_Job_applicationCount
  A->>Rank: calculateApplicantScore
  Rank->>DB: Upsert_ApplicantRanking
  Rank->>DB: Recompute_ranks_percentiles
  A-->>C: Application_created
```

---

### Figure 8. Employer and admin applicant ranking (PDS and AI)

**Figure 8.** Ranking builds a profile from PDS/resume, scores with company or default PDS criteria (~70%) plus AI assessment (~30%), then stores overall score, breakdown, and rank.

```mermaid
flowchart TB
  Start[Start_Rank_Job_or_On_Apply] --> Load[Load_User_PDS_Resume_Docs_Job]
  Load --> Profile[buildApplicantProfileFromPdsAndResume]
  Profile --> PDS[pdsScoring_calculatePDSScore]
  Profile --> Algo[Algorithmic_match_components]
  Profile --> AI[calculateAIScore_OpenAI_or_heuristic]
  PDS --> Merge[Combine_weighted_overallScore]
  Algo --> Merge
  AI --> Merge
  Merge --> Save[Save_ApplicantRanking]
  Save --> Order[Sort_assign_rank_percentile]
  Order --> UI[Employer_Admin_Ranking_UI]
```

---

### Figure 9. Success prediction and job matching data flow

**Figure 9.** Authenticated applicant requests matching jobs; the matcher builds a profile, scores active jobs, filters resume-related matches, optionally enriches top results with AI, and returns paginated predictions.

```mermaid
sequenceDiagram
  participant U as Applicant
  participant C as Client
  participant M as job_matching_routes
  participant JM as job_matcher_service
  participant DB as MongoDB
  participant Cache as memoryCache
  U->>C: Open_Success_Prediction
  C->>M: GET_/api/matching/jobs
  M->>JM: findMatchingJobs
  JM->>DB: buildApplicantProfile
  JM->>DB: Load_active_Jobs_and_stored_Rankings
  JM->>JM: Score_jobs_filter_related
  JM->>JM: enrichTopMatches_optional_AI
  JM->>Cache: Store_results_TTL
  JM-->>M: Paginated_matches
  M-->>C: matchScore_matchDetails_analysis
```

---

### Figure 10. Analytics breakdown and AI insights data flow

**Figure 10.** Admin analytics loads aggregated breakdown data, then requests AI insights; rule-based insights always run, with OpenAI enrichment when the budget allows.

```mermaid
sequenceDiagram
  participant Admin as Admin
  participant C as Client
  participant AR as analytics_routes
  participant AI as analyticsInsights_service
  participant LLM as OpenAI
  participant DB as MongoDB
  Admin->>C: Open_Analytics_Dashboard
  C->>AR: GET_/api/analytics/breakdown
  AR->>DB: Aggregate_stats
  AR-->>C: Chart_payload
  C->>AR: POST_/api/analytics/insights
  AR->>AI: generateAnalyticsInsights
  AI->>AI: buildRuleBasedInsights
  AI->>LLM: Optional_LLM_insights
  AI-->>AR: insights_source_openai_or_rules
  AR-->>C: Display_per_chart_insights
```

---

### Figure 11. File upload to Cloudflare R2

**Figure 11.** Multer writes a local temp file; if R2 is configured the file is uploaded to the bucket and the stored URL is saved on the document or logo/banner record.

```mermaid
sequenceDiagram
  participant U as User
  participant R as Upload_Route
  participant Disk as Local_uploads
  participant R2 as r2Storage
  participant DB as MongoDB
  U->>R: POST_multipart_file
  R->>Disk: multer_save
  R->>R2: persistMulterFileToR2
  alt R2_configured
    R2->>R2: PutObject_bucket_folder
    R2-->>R: storedUrl_storageRef
  else R2_unavailable
    R2-->>R: Keep_local_path
  end
  R->>DB: Save_fileUrl_on_model
  R-->>U: Upload_success
```

---

### Figure 12. API route map by mount path

**Figure 12.** Express mounts under `/api/*` as registered in the application entry (auth, users, jobs, companies, applications, documents, ranking, matching, analytics, career, banners, messaging, email, media).

```mermaid
flowchart TB
  API["Express_/api"]
  API --> Auth["/auth"]
  API --> Users["/users"]
  API --> Jobs["/jobs"]
  API --> Companies["/companies"]
  API --> Applications["/applications"]
  API --> Documents["/documents"]
  API --> Matching["/matching"]
  API --> Rankings["/rankings"]
  API --> Analytics["/analytics"]
  API --> Categories["/categories"]
  API --> Career["/career-paths"]
  API --> Banners["/banners"]
  API --> BannerT["/banner-templates"]
  API --> BannerC["/banner-categories"]
  API --> BannerTags["/banner-tags"]
  API --> Stats["/stats"]
  API --> Messages["/messages"]
  API --> Conversations["/conversations"]
  API --> Email["/email-campaigns"]
  API --> Media["/media"]
```

---

### Figure 13. Core hiring database schema (ER)

**Figure 13.** Core MongoDB collections for users, companies, jobs, documents, resumes, PDS extracts, applications, and applicant rankings, with primary relationships.

```mermaid
erDiagram
  USER ||--o{ COMPANY : adminId
  USER ||--o{ DOCUMENT : owns
  USER ||--o{ RESUME : owns
  USER ||--o{ PDS_EXTRACTED_DATA : owns
  USER ||--o{ APPLICATION : applicantId
  USER ||--o{ APPLICANT_RANKING : applicantId
  USER ||--o{ JOB : createdBy
  COMPANY ||--o{ JOB : companyId
  JOB_CATEGORY ||--o{ JOB : categoryId
  JOB_CATEGORY ||--o| JOB_CATEGORY : parentCategory
  JOB ||--o{ APPLICATION : jobId
  JOB ||--o{ APPLICANT_RANKING : jobId
  DOCUMENT ||--o{ RESUME : documentId
  DOCUMENT ||--o{ PDS_EXTRACTED_DATA : documentId
  DOCUMENT ||--o{ APPLICATION : resume_pds_docs
  APPLICATION ||--o{ APPLICANT_RANKING : applicationId
  USER {
    ObjectId _id
    string email
    string role
    boolean isVerified
    boolean isActive
  }
  COMPANY {
    ObjectId _id
    string name
    ObjectId adminId
    object scoringConfig
  }
  JOB {
    ObjectId _id
    string title
    ObjectId companyId
    ObjectId categoryId
    string status
  }
  JOB_CATEGORY {
    ObjectId _id
    string name
    ObjectId parentCategory
  }
  DOCUMENT {
    ObjectId _id
    ObjectId userId
    string type
    string fileUrl
    object parsedData
  }
  RESUME {
    ObjectId _id
    ObjectId userId
    ObjectId documentId
    object resumeData
  }
  PDS_EXTRACTED_DATA {
    ObjectId _id
    ObjectId userId
    ObjectId documentId
    object data
  }
  APPLICATION {
    ObjectId _id
    ObjectId jobId
    ObjectId applicantId
    string status
    number matchScore
  }
  APPLICANT_RANKING {
    ObjectId _id
    ObjectId jobId
    ObjectId applicantId
    ObjectId applicationId
    number overallScore
    number aiScore
    number rank
  }
```

---

### Figure 14. Career, messaging, banners, analytics, and email schema (ER)

**Figure 14.** Supporting collections for career paths/goals, conversations/messages, banners and catalogs, daily analytics aggregates, and email campaigns.

```mermaid
erDiagram
  USER ||--o{ CAREER_PATH : createdBy
  USER ||--o{ CAREER_PATH : activeCareerPaths
  USER ||--o{ CAREER_GOAL : userId
  USER ||--o{ CONVERSATION : participants
  USER ||--o{ MESSAGE : sender_recipient
  USER ||--o{ BANNER : createdBy
  USER ||--o{ BANNER_TEMPLATE : createdBy
  USER ||--o{ BANNER_CATEGORY : createdBy
  USER ||--o{ BANNER_TAG : createdBy
  USER ||--o{ EMAIL_CAMPAIGN : createdBy
  CONVERSATION ||--o{ MESSAGE : conversationId
  MESSAGE ||--o| MESSAGE : replyToId
  JOB ||--o{ MESSAGE : relatedJobId
  APPLICATION ||--o{ MESSAGE : relatedApplicationId
  JOB ||--o{ EMAIL_CAMPAIGN : attachedJobs
  CAREER_PATH {
    ObjectId _id
    string title
    string category
    object milestones
  }
  CAREER_GOAL {
    ObjectId _id
    ObjectId userId
    string title
    number progress
  }
  CONVERSATION {
    ObjectId _id
    ObjectId participants
    ObjectId lastMessage
  }
  MESSAGE {
    ObjectId _id
    ObjectId conversationId
    ObjectId senderId
    ObjectId recipientId
    string content
  }
  BANNER {
    ObjectId _id
    string title
    string imageUrl
    string category
    string status
  }
  BANNER_TEMPLATE {
    ObjectId _id
    string name
    object templateData
  }
  BANNER_CATEGORY {
    ObjectId _id
    string name
  }
  BANNER_TAG {
    ObjectId _id
    string name
  }
  ANALYTICS {
    ObjectId _id
    string type
    date date
    object data
  }
  EMAIL_CAMPAIGN {
    ObjectId _id
    string name
    string subject
    string status
    object stats
  }
```

---

*End of figures — SmartHire Hub system architecture, data flows, and database schema.*

# Entity-Relationship (ER) Diagram

```mermaid
erDiagram
    USERS ||--o{ GROUPS : "creates"
    USERS ||--o{ GROUP_MEMBERS : "joins"
    GROUPS ||--o{ GROUP_MEMBERS : "has"
    GROUPS ||--o{ EXPENSES : "contains"
    USERS ||--o{ EXPENSES : "pays"
    EXPENSES ||--o{ SPLITS : "divided_into"
    USERS ||--o{ SPLITS : "owes"
    GROUPS ||--o{ SETTLEMENTS : "records"
    USERS ||--o{ SETTLEMENTS : "sends"
    USERS ||--o{ SETTLEMENTS : "receives"

    USERS {
        uuid id PK
        text name
        text email UK
        text upi_id
        timestamptz created_at
    }

    GROUPS {
        uuid id PK
        text name
        text invite_code UK
        uuid created_by FK
        timestamptz created_at
    }

    GROUP_MEMBERS {
        uuid group_id PK,FK
        uuid user_id PK,FK
        timestamptz joined_at
    }

    EXPENSES {
        uuid id PK
        uuid group_id FK
        uuid paid_by FK
        text description
        bigint amount_paise
        text split_type
        boolean is_deleted
        timestamptz created_at
        timestamptz updated_at
    }

    SPLITS {
        uuid id PK
        uuid expense_id FK
        uuid user_id FK
        bigint owed_paise
    }

    SETTLEMENTS {
        uuid id PK
        uuid group_id FK
        uuid from_user FK
        uuid to_user FK
        bigint amount_paise
        boolean is_deleted
        timestamptz created_at
    }
```

CREATE TABLE "users"(
    u_id uuid PRIMARY KEY REFERENCES auth.users(id) ,
    user_name TEXT NOT NULL

);

CREATE TABLE "groups"(
    group_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    group_name TEXT NOT NULL,
    invite_code int8 UNIQUE NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    "created_by" uuid NOT NULL,
    FOREIGN KEY ("created_by") REFERENCES "users"("u_id")
);

CREATE TABLE "group_members"(
    group_id BIGINT NOT NULL,
    user_id uuid NOT NULL,
    "joined_at" timestamptz DEFAULT now() NOT NULL,
    "left_at" timestamptz DEFAULT NULL,
    PRIMARY KEY("group_id", "user_id"),
    FOREIGN KEY("group_id") REFERENCES "groups"("group_id") ON  DELETE CASCADE,
    FOREIGN KEY("user_id") REFERENCES "users"("u_id") ON DELETE RESTRICT
);


CREATE TABLE "payments"(
    "payment_id" BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    "group_id" BIGINT NOT NULL,
    "payer_id" uuid NOT NULL,
    "receiver_id" uuid NOT NULL,
    "amount_paise" BIGINT NOT NULL CHECK("amount_paise" > 0),
    "paid_at" timestamptz NOT NULL DEFAULT NOW(),
    "deleted_at" timestamptz DEFAULT NULL,
    FOREIGN KEY ("group_id", "payer_id") REFERENCES "group_members"("group_id", "user_id"),  
    FOREIGN KEY ("group_id","receiver_id") REFERENCES "group_members"("group_id","user_id"), 
    FOREIGN KEY (group_id) REFERENCES groups(group_id) ON DELETE CASCADE,
    CHECK( payer_id != receiver_id)
);


CREATE TYPE "split_type" AS ENUM('equal', 'exact', 'percentage');

CREATE TABLE "expenses"(
    "expense_id" BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    "group_id" BIGINT NOT NULL,
    "payer_id" uuid NOT NULL,
    "amount_paise" BIGINT NOT NULL CHECK("amount_paise" > 0),
    "split_type" split_type NOT NULL,
    "created_at" timestamptz NOT NULL DEFAULT now(),
    "description" TEXT DEFAULT '' CHECK(length(description) <= 120) NOT NULL,
    "deleted_at" timestamptz DEFAULT NULL,
    "created_by" uuid NOT NULL,
    FOREIGN KEY ("group_id", "payer_id") REFERENCES "group_members"("group_id", "user_id"),
    FOREIGN KEY ("group_id", "created_by") REFERENCES "group_members"("group_id", "user_id"),
    FOREIGN KEY (group_id) REFERENCES groups(group_id) ON DELETE CASCADE,
    UNIQUE("expense_id", "group_id")
);

CREATE TABLE "expense_shares"(
    "expense_id" BIGINT NOT NULL,
    "group_id" BIGINT NOT NULL,
    "user_id" uuid NOT NULL,
    "share_paise" BIGINT NOT NULL CHECK ("share_paise" >= 0),
    PRIMARY KEY("expense_id","group_id","user_id"),
    FOREIGN KEY ("expense_id", "group_id") REFERENCES "expenses"("expense_id","group_id")
    ON DELETE CASCADE,
    FOREIGN KEY("group_id", "user_id") REFERENCES "group_members"("group_id","user_id")
);

CREATE INDEX "expense_group_id_index_active" ON "expenses"("group_id") WHERE deleted_at IS NULL;
CREATE INDEX "payment_group_id" ON "payments"("group_id");
CREATE INDEX "my_groups_index" ON "group_members"("user_id") WHERE left_at IS NULL;
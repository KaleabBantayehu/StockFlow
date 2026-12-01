CREATE TABLE "inventory_items" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "inventory_items_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"name" varchar(120) NOT NULL,
	"category" varchar(80) NOT NULL,
	"unit" varchar(10) NOT NULL,
	"quantity" numeric(12, 3) DEFAULT '0' NOT NULL,
	"minimum_stock" numeric(12, 3) NOT NULL,
	"unit_cost" numeric(12, 2) NOT NULL,
	"created_at" timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
	"archived_at" timestamp with time zone,
	CONSTRAINT "inventory_items_name_nonempty" CHECK (length(btrim("inventory_items"."name")) > 0),
	CONSTRAINT "inventory_items_category_nonempty" CHECK (length(btrim("inventory_items"."category")) > 0),
	CONSTRAINT "inventory_items_unit_valid" CHECK ("inventory_items"."unit" IN ('KG', 'G', 'L', 'ML', 'PIECE', 'PACK', 'BOX', 'BOTTLE')),
	CONSTRAINT "inventory_items_quantity_nonnegative" CHECK ("inventory_items"."quantity" >= 0),
	CONSTRAINT "inventory_items_minimum_stock_nonnegative" CHECK ("inventory_items"."minimum_stock" >= 0),
	CONSTRAINT "inventory_items_unit_cost_nonnegative" CHECK ("inventory_items"."unit_cost" >= 0)
);
--> statement-breakpoint
CREATE TABLE "stock_movements" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "stock_movements_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"item_id" integer NOT NULL,
	"type" varchar(3) NOT NULL,
	"quantity" numeric(12, 3) NOT NULL,
	"reason" varchar(250) NOT NULL,
	"created_at" timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
	CONSTRAINT "stock_movements_type_valid" CHECK ("stock_movements"."type" IN ('IN', 'OUT')),
	CONSTRAINT "stock_movements_quantity_positive" CHECK ("stock_movements"."quantity" > 0),
	CONSTRAINT "stock_movements_reason_nonempty" CHECK (length(btrim("stock_movements"."reason")) > 0)
);
--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_item_id_inventory_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."inventory_items"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_stock_movements_history" ON "stock_movements" USING btree ("created_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "idx_stock_movements_item_history" ON "stock_movements" USING btree ("item_id","created_at" DESC NULLS LAST,"id" DESC NULLS LAST);
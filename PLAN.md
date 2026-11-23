# PLAN

## Step 1: Guardrails

- Create AGENTS.md with CONSTRAINTS and commands ✓
- Create CLAUDE.md with `@AGENTS.md` ✓
- No project hooks available (no .claude/ or .pi/ directories)

## Step 2: Project setup

- Update deno.json: add imports (@anthropic-ai/sdk, zod@4, @types/node), add seed/check tasks, update fmt config
- Update .gitignore: add .env
- Create .env.example
- Clean up assets/styles.css (remove .fresh-gradient)
- Clean up routes/_app.tsx (add color-scheme meta tag)
- Delete template files (Counter, logo.svg, api/[name].tsx) — done

## Step 3: Core libraries

- lib/utils.ts — plural function, price format function
- lib/cart.ts — pure cart functions (addToCart, removeFromCart, setQuantity, total)
- lib/chat.ts — chat client factory, chatDeps export
- components/icons.tsx — inline SVG icon components

## Step 4: Cart state

- islands/cart-store.ts — Preact signal cart, localStorage persistence

## Step 5: Islands

- islands/AddToCartButton.tsx — add-to-cart button island
- islands/HeaderCounter.tsx — header counter island
- islands/CartPanel.tsx — cart panel island
- islands/ChatWindow.tsx — chat dialog island

## Step 6: Pages

- routes/index.tsx — catalog page with categories, cards, cart panel, chat button
- routes/credits.tsx — photo credits page

## Step 7: API

- routes/api/chat.ts — chat endpoint with Zod validation, Anthropic SDK

## Step 8: Database

- data/seed.ts — seed script creating products table and inserting 30 products
- deno task seed

## Step 9: Tests

- tests/cart_test.ts — cart pure functions
- tests/plurals_test.ts — plural function
- tests/price_test.ts — price format function
- tests/chat_test.ts — chat API with mocked SDK
- tests/seed_test.ts — seed verification

## Step 10: Final checks

- deno fmt, deno task check
- Verify data-testid attributes
- README.md

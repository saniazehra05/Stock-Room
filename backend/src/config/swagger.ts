import swaggerJsdoc from "swagger-jsdoc";
import type { Options } from "swagger-jsdoc";

const options: Options = {
  definition: {
    openapi: "3.0.3",
    info: {
      title: "StockRoom Backend API",
      version: "1.0.0",
      description: "REST API for the StockRoom pharmacy inventory platform.",
    },
    servers: [
      {
        url: process.env.API_BASE_URL || "http://localhost:4000",
        description: "Local development server",
      },
    ],
    components: {
      securitySchemes: {
        sessionCookie: {
          type: "apiKey",
          in: "cookie",
          name: "stockroom_session",
        },
      },
      schemas: {
        ApiError: {
          type: "object",
          properties: {
            error: {
              type: "object",
              properties: {
                code: { type: "string" },
                message: { type: "string" },
                details: {},
              },
              required: ["code", "message"],
            },
          },
          required: ["error"],
        },
        LoginRequest: {
          type: "object",
          properties: {
            username: { type: "string", example: "meera" },
            password: { type: "string", example: "StockRoom#2026" },
          },
          required: ["username", "password"],
        },
        Medicine: {
          type: "object",
          properties: {
            id: { type: "string" },
            name: { type: "string" },
            genericName: { type: "string", nullable: true },
            manufacturer: { type: "string", nullable: true },
            form: { type: "string" },
            strength: { type: "string" },
            unitLabel: { type: "string" },
            hsnCode: { type: "string", nullable: true },
            schedule: { type: "string", enum: ["NONE", "H"] },
            unitCost: { type: "number" },
          },
        },
        Site: {
          type: "object",
          properties: {
            id: { type: "string" },
            name: { type: "string" },
            code: { type: "string" },
            type: { type: "string", enum: ["WAREHOUSE", "STORE"] },
            is24Hours: { type: "boolean" },
            active: { type: "boolean" },
            address: { type: "string", nullable: true },
          },
        },
        Supplier: {
          type: "object",
          properties: {
            id: { type: "string" },
            name: { type: "string" },
            address: { type: "string" },
            returnWindowDays: { type: "integer" },
            active: { type: "boolean" },
          },
        },
      },
    },
    security: [{ sessionCookie: [] }],
    tags: [
      { name: "Health", description: "Service health checks" },
      { name: "Auth", description: "Authentication and session management" },
      { name: "Dashboard", description: "Dashboard summaries" },
      { name: "Items", description: "Medicine and pack-size management" },
      { name: "Sites", description: "Site and rack management" },
      { name: "Suppliers", description: "Supplier management" },
    ],
    paths: {
      "/api/health": {
        get: {
          tags: ["Health"],
          summary: "Check backend and database health",
          security: [],
          responses: {
            "200": { description: "Backend and database are available" },
            "503": { description: "Database is unavailable" },
          },
        },
      },
      "/api/auth/login": {
        post: {
          tags: ["Auth"],
          summary: "Sign in",
          security: [],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/LoginRequest" },
              },
            },
          },
          responses: {
            "200": { description: "Signed in successfully" },
            "401": {
              description: "Invalid credentials",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/ApiError" },
                },
              },
            },
          },
        },
      },
      "/api/auth/me": {
        get: {
          tags: ["Auth"],
          summary: "Get the current session user",
          responses: {
            "200": { description: "Current session user" },
            "401": { description: "Not authenticated" },
          },
        },
        patch: {
          tags: ["Auth"],
          summary: "Switch the active site",
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  properties: { siteId: { type: "string", nullable: true } },
                  required: ["siteId"],
                },
              },
            },
          },
          responses: {
            "200": { description: "Active site updated" },
            "401": { description: "Not authenticated" },
            "403": { description: "Site access denied" },
          },
        },
      },
      "/api/auth/logout": {
        post: {
          tags: ["Auth"],
          summary: "End the current session",
          responses: { "200": { description: "Signed out" } },
        },
      },
      "/api/dashboard": {
        get: {
          tags: ["Dashboard"],
          summary: "Get dashboard summary",
          responses: {
            "200": { description: "Dashboard data" },
            "401": { description: "Not authenticated" },
          },
        },
      },
      "/api/items": {
        get: {
          tags: ["Items"],
          summary: "List or search medicines",
          parameters: [
            {
              name: "q",
              in: "query",
              required: false,
              schema: { type: "string" },
              description: "Medicine name, generic name, or barcode",
            },
          ],
          responses: {
            "200": {
              description: "Matching medicines",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      items: {
                        type: "array",
                        items: { $ref: "#/components/schemas/Medicine" },
                      },
                    },
                  },
                },
              },
            },
          },
        },
        post: {
          tags: ["Items"],
          summary: "Create a medicine",
          responses: {
            "201": { description: "Medicine created" },
            "400": { description: "Validation or duplicate barcode error" },
          },
        },
      },
      "/api/setup/sites": {
        get: {
          tags: ["Sites"],
          summary: "List sites",
          responses: { "200": { description: "Sites and racks" } },
        },
        post: {
          tags: ["Sites"],
          summary: "Create a site",
          responses: { "201": { description: "Site created" } },
        },
      },
      "/api/setup/suppliers": {
        get: {
          tags: ["Suppliers"],
          summary: "List suppliers",
          responses: { "200": { description: "Supplier list" } },
        },
        post: {
          tags: ["Suppliers"],
          summary: "Create a supplier",
          responses: { "201": { description: "Supplier created" } },
        },
      },
    },
  },
  apis: [],
};

export const swaggerSpec = swaggerJsdoc(options);

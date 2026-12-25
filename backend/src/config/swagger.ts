import swaggerJsdoc from "swagger-jsdoc";
import type { Options } from "swagger-jsdoc";

const genericRequestSchema = {
  type: "object",
  additionalProperties: true,
};

const apiErrorResponse = (description: string) => ({
  description,
  content: {
    "application/json": {
      schema: { $ref: "#/components/schemas/ApiError" },
    },
  },
});

type ApiParameter = {
  name: string;
  in: "path" | "query";
  required?: boolean;
  description?: string;
  schema: { type: string; format?: string };
};

type OperationOptions = {
  public?: boolean;
  description?: string;
  successStatus?: number;
  successDescription?: string;
  parameters?: ApiParameter[];
  requestBody?: object;
  extraResponses?: Record<string, object>;
};

const jsonRequestBody = (schema: object = genericRequestSchema) => ({
  required: true,
  content: {
    "application/json": { schema },
  },
});

const multipartRequestBody = {
  required: true,
  content: {
    "multipart/form-data": {
      schema: { $ref: "#/components/schemas/ImportUploadRequest" },
    },
    "application/json": {
      schema: { $ref: "#/components/schemas/ImportCommitRequest" },
    },
  },
};

const operation = (
  tag: string,
  summary: string,
  options: OperationOptions = {}
) => ({
  tags: [tag],
  summary,
  ...(options.description ? { description: options.description } : {}),
  ...(options.public ? { security: [] } : {}),
  ...(options.parameters ? { parameters: options.parameters } : {}),
  ...(options.requestBody ? { requestBody: options.requestBody } : {}),
  responses: {
    [options.successStatus ?? 200]: {
      description: options.successDescription ?? "Request completed successfully.",
    },
    "400": apiErrorResponse("Invalid request or validation error."),
    "401": apiErrorResponse("Authentication required or session expired."),
    "403": apiErrorResponse("The user does not have permission for this operation."),
    "404": apiErrorResponse("The requested resource was not found."),
    "409": apiErrorResponse("The request conflicts with the current resource state."),
    "500": apiErrorResponse("Unexpected server error."),
    ...options.extraResponses,
  },
});

const query = (name: string, description: string): ApiParameter => ({
  name,
  in: "query",
  required: false,
  description,
  schema: { type: "string" },
});

const pathId: ApiParameter = {
  name: "id",
  in: "path",
  required: true,
  description: "Resource identifier.",
  schema: { type: "string" },
};

const healthPath = {
  get: operation("Health", "Check backend and database health", {
    public: true,
    extraResponses: {
      "503": { description: "Database is unavailable." },
    },
  }),
};

const authOrganizationSitesPath = {
  get: operation("Auth", "List public store sites for an organization code", {
    public: true,
    parameters: [query("code", "Organization code.")],
  }),
};

const authLoginPath = {
  post: operation("Auth", "Sign in and create a session", {
    public: true,
    requestBody: jsonRequestBody({ $ref: "#/components/schemas/LoginRequest" }),
    extraResponses: {
      "401": apiErrorResponse("Organization code, username, or password is invalid."),
    },
  }),
};

const authMePath = {
  get: operation("Auth", "Get the current session user"),
  patch: operation("Auth", "Switch the active site", {
    requestBody: jsonRequestBody({ $ref: "#/components/schemas/SwitchSiteRequest" }),
  }),
};

const authLogoutPath = {
  post: operation("Auth", "End the current session", {
    public: true,
    successDescription: "Session ended and the session cookie was cleared.",
  }),
};

const authChangePasswordPath = {
  post: operation("Auth", "Change the current user's password", {
    requestBody: jsonRequestBody({ $ref: "#/components/schemas/ChangePasswordRequest" }),
  }),
};

const authSignupPath = {
  post: operation("Auth", "Register store staff for an organization", {
    public: true,
    successStatus: 201,
    requestBody: jsonRequestBody({ $ref: "#/components/schemas/SignupRequest" }),
  }),
};

const itemsPath = {
  get: operation("Items", "List or search medicines", {
    parameters: [
      query("q", "Search by medicine name, generic name, or barcode."),
      query("search", "Alternative search query."),
    ],
  }),
  post: operation("Items", "Create a medicine and its pack sizes", {
    successStatus: 201,
    requestBody: jsonRequestBody({ $ref: "#/components/schemas/CreateMedicineRequest" }),
  }),
};

const itemPath = {
  get: operation("Items", "Get a medicine by ID", { parameters: [pathId] }),
  patch: operation("Items", "Update a medicine by ID", {
    parameters: [pathId],
    requestBody: jsonRequestBody({ $ref: "#/components/schemas/UpdateMedicineRequest" }),
  }),
};

const dashboardPath = {
  get: operation("Dashboard", "Get the dashboard summary"),
};

const sitesPath = {
  get: operation("Sites", "List sites and racks"),
  post: operation("Sites", "Create a site or add a rack", {
    successStatus: 201,
    requestBody: jsonRequestBody({ $ref: "#/components/schemas/SiteMutationRequest" }),
  }),
  patch: operation("Sites", "Update a site or its rack configuration", {
    requestBody: jsonRequestBody(),
  }),
};

const sitePath = {
  patch: operation("Sites", "Update a site by ID", {
    parameters: [pathId],
    requestBody: jsonRequestBody({ $ref: "#/components/schemas/UpdateSiteRequest" }),
  }),
};

const suppliersPath = {
  get: operation("Suppliers", "List suppliers"),
  post: operation("Suppliers", "Create a supplier", {
    successStatus: 201,
    requestBody: jsonRequestBody({ $ref: "#/components/schemas/SupplierRequest" }),
  }),
  patch: operation("Suppliers", "Update a supplier", {
    requestBody: jsonRequestBody({ $ref: "#/components/schemas/SupplierRequest" }),
  }),
};

const usersPath = {
  get: operation("Users", "List organization users"),
  post: operation("Users", "Create a user", {
    successStatus: 201,
    requestBody: jsonRequestBody({ $ref: "#/components/schemas/CreateUserRequest" }),
  }),
};

const userPath = {
  patch: operation("Users", "Enable or disable a user", {
    parameters: [pathId],
    requestBody: jsonRequestBody({ $ref: "#/components/schemas/ToggleUserRequest" }),
  }),
};

const importPath = {
  get: operation("Imports", "List import jobs"),
  post: operation("Imports", "Upload an import file or commit a validated import", {
    description:
      "GK exports with QTY_WH and QTY_S01-QTY_S06 are checked for mapped sites, integer nonnegative quantities, duplicate catalog data, and valid unexpired stock batches. Commit creates new catalog items, synthetic opening-stock batches, site balances, and auditable stock movements. Existing records are preserved; invalid rows remain held for review.",
    requestBody: multipartRequestBody,
    extraResponses: {
      "201": { description: "Import file was accepted and processed." },
      "409": apiErrorResponse("Mapped sites are missing or data changed after the file was checked."),
      "413": apiErrorResponse("Import file exceeds the 10 MB limit."),
    },
  }),
};

const ordersPath = {
  get: operation("Orders", "List purchase orders"),
  post: operation("Orders", "Create a purchase order", {
    successStatus: 201,
    requestBody: jsonRequestBody({ $ref: "#/components/schemas/PurchaseOrderRequest" }),
  }),
};

const requestsPath = {
  get: operation("Requests", "List stock requests", {
    parameters: [query("siteId", "Filter requests for a site.")],
  }),
  post: operation("Requests", "Create a stock request", {
    successStatus: 201,
    requestBody: jsonRequestBody({ $ref: "#/components/schemas/StockRequest" }),
  }),
};

const stockPath = {
  get: operation("Stock", "Get stock by product", {
    parameters: [
      query("productId", "Medicine or product identifier."),
      query("siteId", "Site identifier."),
    ],
  }),
};

const stockFindPath = {
  get: operation("Stock", "Search stock", {
    parameters: [query("q", "Medicine name, generic name, or barcode.")],
  }),
};

const stockCardPath = {
  get: operation("Stock", "Get a medicine stock card", {
    parameters: [
      query("medicineId", "Medicine identifier."),
      query("siteId", "Site identifier."),
    ],
  }),
  post: operation("Stock", "Reverse a stock movement", {
    requestBody: jsonRequestBody({ $ref: "#/components/schemas/ReverseMovementRequest" }),
  }),
};

const receiptsPath = {
  get: operation("Receipts", "List open purchase orders for receipt"),
  post: operation("Receipts", "Receive a purchase order delivery", {
    requestBody: jsonRequestBody({ $ref: "#/components/schemas/ReceiptRequest" }),
  }),
};

const dispatchPath = {
  get: operation("Dispatch", "Get dispatch options"),
  post: operation("Dispatch", "Dispatch stock to another site", {
    successStatus: 201,
    extraResponses: {
      "200": { description: "An idempotent retry returned the existing dispatch." },
    },
    requestBody: jsonRequestBody({ $ref: "#/components/schemas/DispatchRequest" }),
  }),
};

const transfersPath = {
  get: operation("Transfers", "List transfers"),
  post: operation("Transfers", "Create a transfer by dispatching stock", {
    successStatus: 201,
    extraResponses: {
      "200": { description: "An idempotent retry returned the existing transfer." },
    },
    requestBody: jsonRequestBody({ $ref: "#/components/schemas/DispatchRequest" }),
  }),
  patch: operation("Transfers", "Close a transfer", {
    requestBody: jsonRequestBody({ $ref: "#/components/schemas/CloseTransferRequest" }),
  }),
};

const transferPath = {
  get: operation("Transfers", "Get a transfer by ID", { parameters: [pathId] }),
};

const receiveTransferPath = {
  post: operation("Transfers", "Record transfer arrival", {
    parameters: [pathId],
    requestBody: jsonRequestBody({ $ref: "#/components/schemas/ReceiveTransferRequest" }),
  }),
};

const vanArrivalsPath = {
  get: operation("Van arrivals", "List pending arrivals", {
    parameters: [
      query("siteId", "Filter arrivals for a site."),
      query("number", "Filter by transfer number."),
    ],
  }),
  post: operation("Van arrivals", "Record an arrival at a store", {
    requestBody: jsonRequestBody({ $ref: "#/components/schemas/ReceiveTransferRequest" }),
  }),
};

const issuesPath = {
  get: operation("Issues", "Get medicine and batch options for issuing", {
    parameters: [
      query("siteId", "Site identifier."),
      query("medicineId", "Medicine identifier."),
      query("quantity", "Requested quantity."),
    ],
  }),
  post: operation("Issues", "Issue medicine to a patient", {
    requestBody: jsonRequestBody({ $ref: "#/components/schemas/IssueRequest" }),
  }),
};

const countsPath = {
  get: operation("Counts", "Get blind-count items", {
    parameters: [
      query("siteId", "Site identifier."),
      query("rackId", "Rack identifier."),
    ],
  }),
  post: operation("Counts", "Save or submit a blind count", {
    requestBody: jsonRequestBody({ $ref: "#/components/schemas/CountRequest" }),
  }),
};

const approveCountPath = {
  post: operation("Counts", "Approve or request a recount for a count line", {
    parameters: [pathId],
    requestBody: jsonRequestBody({ $ref: "#/components/schemas/CountApprovalRequest" }),
  }),
};

const approvalsPath = {
  get: operation("Approvals", "List pending approvals"),
  post: operation("Approvals", "Approve or reject a pending count adjustment", {
    requestBody: jsonRequestBody(),
  }),
};

const adjustmentsPath = {
  get: operation("Adjustments", "List stock adjustments", {
    parameters: [query("siteId", "Filter adjustments for a site.")],
  }),
  post: operation("Adjustments", "Create a stock adjustment", {
    successStatus: 201,
    requestBody: jsonRequestBody({ $ref: "#/components/schemas/AdjustmentRequest" }),
  }),
};

const schedulePath = {
  get: operation("Schedule H", "List Schedule H medicine issues", {
    parameters: [
      query("from", "Start date in YYYY-MM-DD format."),
      query("to", "End date in YYYY-MM-DD format."),
    ],
  }),
};

const returnsPath = {
  get: operation("Returns", "List expiring stock and supplier return candidates", {
    parameters: [
      query("supplierId", "Filter by supplier."),
      query("date", "As-of date in YYYY-MM-DD format."),
      query("asOnDate", "Alternative as-of date in YYYY-MM-DD format."),
    ],
  }),
  post: operation("Returns", "Manage a supplier return", {
    successStatus: 201,
    extraResponses: {
      "200": { description: "Supplier return was updated or confirmed." },
    },
    requestBody: jsonRequestBody(),
  }),
};

const paths = {
  "/api/health": healthPath,
  "/api/v1/health": healthPath,
  "/api/auth/organization-sites": authOrganizationSitesPath,
  "/api/v1/auth/organization-sites": authOrganizationSitesPath,
  "/api/auth/login": authLoginPath,
  "/api/v1/auth/login": authLoginPath,
  "/api/auth/me": authMePath,
  "/api/v1/auth/me": authMePath,
  "/api/auth/logout": authLogoutPath,
  "/api/v1/auth/logout": authLogoutPath,
  "/api/auth/change-password": authChangePasswordPath,
  "/api/v1/auth/change-password": authChangePasswordPath,
  "/api/auth/signup": authSignupPath,
  "/api/v1/auth/signup": authSignupPath,
  "/api/dashboard": {
    get: operation("Dashboard", "Get the dashboard summary"),
  },
  "/api/items": itemsPath,
  "/api/v1/products": itemsPath,
  "/api/items/{id}": itemPath,
  "/api/v1/products/{id}": itemPath,
  "/api/setup/sites": sitesPath,
  "/api/setup/sites/{id}": sitePath,
  "/api/setup/suppliers": suppliersPath,
  "/api/setup/users": usersPath,
  "/api/setup/users/{id}": userPath,
  "/api/setup/import": importPath,
  "/api/movement/orders": ordersPath,
  "/api/movement/requests": requestsPath,
  "/api/stock": stockPath,
  "/api/v1/stock": stockPath,
  "/api/stock/find": stockFindPath,
  "/api/v1/stock/find": stockFindPath,
  "/api/stock/card": stockCardPath,
  "/api/v1/stock/card": stockCardPath,
  "/api/movement/receive": receiptsPath,
  "/api/v1/receipts": receiptsPath,
  "/api/movement/dispatch": dispatchPath,
  "/api/movement/transfers": transfersPath,
  "/api/v1/transfers": transfersPath,
  "/api/movement/transfers/{id}": transferPath,
  "/api/v1/transfers/{id}": transferPath,
  "/api/movement/transfers/{id}/receive": receiveTransferPath,
  "/api/v1/transfers/{id}/receive": receiveTransferPath,
  "/api/movement/van-arrivals": vanArrivalsPath,
  "/api/movement/issue": issuesPath,
  "/api/v1/issues": issuesPath,
  "/api/control/count": countsPath,
  "/api/v1/counts": countsPath,
  "/api/control/count/{id}/approve": approveCountPath,
  "/api/v1/counts/{id}/approve": approveCountPath,
  "/api/control/approvals": approvalsPath,
  "/api/control/adjust": adjustmentsPath,
  "/api/control/schedule-h": schedulePath,
  "/api/control/expiring": returnsPath,
  "/api/v1/reports/returns": returnsPath,
};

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
        description: "Configured backend API server.",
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
            organizationCode: { type: "string" },
            username: { type: "string" },
            password: { type: "string", format: "password" },
          },
          required: ["organizationCode", "username", "password"],
        },
        SignupRequest: {
          type: "object",
          properties: {
            organizationCode: { type: "string" },
            username: { type: "string" },
            fullName: { type: "string" },
            password: { type: "string", format: "password" },
          },
          required: ["organizationCode", "username", "fullName", "password"],
        },
        ChangePasswordRequest: {
          type: "object",
          properties: {
            password: { type: "string", minLength: 8, format: "password" },
          },
          required: ["password"],
        },
        SwitchSiteRequest: {
          type: "object",
          properties: {
            siteId: { type: "string", nullable: true },
          },
          required: ["siteId"],
        },
        CreateMedicineRequest: {
          type: "object",
          properties: {
            name: { type: "string" },
            genericName: { type: "string", nullable: true },
            manufacturer: { type: "string", nullable: true },
            form: { type: "string" },
            strength: { type: "string" },
            unitLabel: { type: "string" },
            hsnCode: { type: "string", nullable: true },
            schedule: { type: "string", enum: ["NONE", "H"] },
            unitCost: { type: "number", minimum: 0 },
            packSizes: {
              type: "array",
              minItems: 1,
              items: {
                type: "object",
                properties: {
                  packName: { type: "string" },
                  unitsInPack: { type: "integer", minimum: 1 },
                  barcode: { type: "string", nullable: true },
                  defaultCostPerPack: { type: "number", minimum: 0 },
                },
                required: ["packName", "unitsInPack"],
              },
            },
          },
          required: ["name", "form", "strength", "packSizes"],
        },
        UpdateMedicineRequest: genericRequestSchema,
        SiteMutationRequest: {
          type: "object",
          description: "Use action ADD_SITE to create a site or ADD_RACK to add a rack.",
          properties: {
            action: { type: "string", enum: ["ADD_SITE", "ADD_RACK"] },
            siteId: { type: "string" },
            name: { type: "string" },
            code: { type: "string" },
            type: { type: "string", enum: ["WAREHOUSE", "STORE"] },
            rackCount: { type: "integer", minimum: 0, maximum: 30 },
          },
          additionalProperties: true,
        },
        UpdateSiteRequest: genericRequestSchema,
        SupplierRequest: {
          type: "object",
          properties: {
            id: { type: "string" },
            name: { type: "string" },
            address: { type: "string" },
            returnWindowDays: { type: "integer", minimum: 0 },
            active: { type: "boolean" },
          },
          required: ["name", "address"],
        },
        CreateUserRequest: {
          type: "object",
          properties: {
            fullName: { type: "string" },
            username: { type: "string" },
            roleCode: {
              type: "string",
              enum: [
                "ADMINISTRATOR",
                "WAREHOUSE_MANAGER",
                "STORE_MANAGER",
                "PHARMACIST",
                "STORE_STAFF",
              ],
            },
            siteIds: { type: "array", items: { type: "string" } },
            temporaryPassword: { type: "string", format: "password" },
          },
          required: ["fullName", "username", "roleCode", "temporaryPassword"],
        },
        ToggleUserRequest: {
          type: "object",
          properties: { active: { type: "boolean" } },
          required: ["active"],
        },
        ImportUploadRequest: {
          type: "object",
          properties: {
            file: { type: "string", format: "binary" },
          },
          required: ["file"],
        },
        ImportCommitRequest: {
          type: "object",
          properties: {
            action: { type: "string", enum: ["COMMIT"] },
            jobId: { type: "string" },
          },
          required: ["action", "jobId"],
        },
        PurchaseOrderRequest: genericRequestSchema,
        StockRequest: genericRequestSchema,
        ReverseMovementRequest: {
          type: "object",
          properties: {
            movementId: { type: "string" },
            reason: { type: "string", minLength: 2 },
          },
          required: ["movementId", "reason"],
        },
        ReceiptRequest: genericRequestSchema,
        DispatchRequest: genericRequestSchema,
        ReceiveTransferRequest: genericRequestSchema,
        IssueRequest: genericRequestSchema,
        CountRequest: genericRequestSchema,
        CountApprovalRequest: genericRequestSchema,
        AdjustmentRequest: genericRequestSchema,
        CloseTransferRequest: genericRequestSchema,
      },
    },
    security: [{ sessionCookie: [] }],
    tags: [
      { name: "Health", description: "Service health checks." },
      { name: "Auth", description: "Authentication and session management." },
      { name: "Dashboard", description: "Dashboard summaries." },
      { name: "Items", description: "Medicine and pack-size management." },
      { name: "Sites", description: "Site and rack management." },
      { name: "Suppliers", description: "Supplier management." },
      { name: "Users", description: "Organization user management." },
      { name: "Imports", description: "Medicine and stock data imports." },
      { name: "Stock", description: "Stock search, cards, and reversals." },
      { name: "Orders", description: "Purchase order management." },
      { name: "Requests", description: "Inter-site stock requests." },
      { name: "Receipts", description: "Purchase order receipts." },
      { name: "Dispatch", description: "Stock dispatch operations." },
      { name: "Transfers", description: "Inter-site transfers." },
      { name: "Van arrivals", description: "Store transfer arrivals." },
      { name: "Issues", description: "Patient medicine issue operations." },
      { name: "Counts", description: "Blind counts and count approvals." },
      { name: "Approvals", description: "Pending stock approvals." },
      { name: "Adjustments", description: "Stock adjustments." },
      { name: "Schedule H", description: "Schedule H registers." },
      { name: "Returns", description: "Expiring stock and supplier returns." },
    ],
    paths,
  },
  apis: [],
};

export const swaggerSpec = swaggerJsdoc(options);

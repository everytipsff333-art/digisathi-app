import { getCloudflareContext } from "@opennextjs/cloudflare";
import { after } from "next/server";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { logServerError } from "@/lib/server-error";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
};
const requestClients = new WeakMap<object, PrismaClient>();

function createPrismaClient(connectionString: string) {
  const adapter = new PrismaPg({
    connectionString,
    max: 5,
    connectionTimeoutMillis: 5000,
  });

  return new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });
}

function getLocalPrismaClient() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL must be set before using the database.");
  }

  globalForPrisma.prisma ??= createPrismaClient(connectionString);
  return globalForPrisma.prisma;
}

async function getRequestPrismaClient() {
  const context = await getCloudflareContext({ async: true });
  const requestContext = context.ctx as object;
  const existingClient = requestClients.get(requestContext);

  if (existingClient) {
    return existingClient;
  }

  const hyperdrive = (
    context.env as typeof context.env & {
      HYPERDRIVE?: { connectionString?: string };
    }
  ).HYPERDRIVE;

  if (!hyperdrive?.connectionString) {
    if (process.env.NODE_ENV !== "production") {
      return getLocalPrismaClient();
    }
    throw new Error("The HYPERDRIVE binding is not configured for this Worker.");
  }

  const client = createPrismaClient(hyperdrive.connectionString);
  requestClients.set(requestContext, client);
  after(async () => {
    try {
      await client.$disconnect();
    } catch (error) {
      logServerError("prisma.disconnect", error);
    } finally {
      requestClients.delete(requestContext);
    }
  });

  return client;
}

export async function getPrismaClient() {
  try {
    return await getRequestPrismaClient();
  } catch (error) {
    if (process.env.NODE_ENV === "production") {
      throw error;
    }
    return getLocalPrismaClient();
  }
}

function invokePrismaOperation(
  clientProperty: string,
  operation: string,
  args: unknown[],
) {
  return getPrismaClient()
    .then((client) => {
      const owner = Reflect.get(client, clientProperty);
      const method = Reflect.get(owner, operation) as (...values: unknown[]) => unknown;
      return method.apply(owner, args);
    })
    .catch((error: unknown) => {
      logServerError(`prisma.${clientProperty}.${operation}`, error);
      throw error;
    });
}

export const prisma = new Proxy({} as PrismaClient, {
  get(_target, clientProperty) {
    if (typeof clientProperty !== "string") {
      return undefined;
    }

    if (clientProperty.startsWith("$")) {
      return (...args: unknown[]) =>
        getPrismaClient()
          .then((client) => {
            const method = Reflect.get(client, clientProperty) as (...values: unknown[]) => unknown;
            return method.apply(client, args);
          })
          .catch((error: unknown) => {
            logServerError(`prisma.${clientProperty}`, error);
            throw error;
          });
    }

    return new Proxy({}, {
      get(_delegate, operation) {
        if (typeof operation !== "string") {
          return undefined;
        }
        return (...args: unknown[]) =>
          invokePrismaOperation(clientProperty, operation, args);
      },
    });
  },
});

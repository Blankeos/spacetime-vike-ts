import type { Infer } from "spacetimedb"
import { DbConnection, tables } from "../module_bindings"
import type { Person } from "../module_bindings/types"

const HOST = process.env.SPACETIMEDB_HOST ?? "ws://localhost:3000"
const DB_NAME = process.env.SPACETIMEDB_DB_NAME ?? "vike-ts"

export type PersonData = Infer<typeof Person>

export async function fetchPeople(): Promise<PersonData[]> {
  return new Promise((resolve, reject) => {
    const timeoutId = setTimeout(() => {
      reject(new Error("SpacetimeDB connection timeout"))
    }, 10000)

    DbConnection.builder()
      .withUri(HOST)
      .withDatabaseName(DB_NAME)
      .onConnect((conn) => {
        // Subscribe to all people
        conn
          .subscriptionBuilder()
          .onApplied(() => {
            clearTimeout(timeoutId)
            // Get all people from the cache
            const people = Array.from(conn.db.person.iter())
            conn.disconnect()
            resolve(people)
          })
          .onError((ctx) => {
            clearTimeout(timeoutId)
            conn.disconnect()
            reject(ctx.event ?? new Error("Subscription error"))
          })
          .subscribe(tables.person)
      })
      .onConnectError((_ctx, error) => {
        clearTimeout(timeoutId)
        reject(error)
      })
      .build()
  })
}

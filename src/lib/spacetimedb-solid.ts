import {
  type Accessor,
  createEffect,
  createMemo,
  createResource,
  createSignal,
  onCleanup,
} from "solid-js"
import type { PersonData } from "@/lib/spacetimedb-server"
import { type DbConnection, type ReducerEventContext, reducers, tables } from "@/module_bindings"

const HOST = import.meta.env.SPACETIMEDB_HOST ?? "ws://localhost:3000"
const DB_NAME = import.meta.env.SPACETIMEDB_DB_NAME ?? "vike-ts"

// Global connection state
const [connection, setConnection] = createSignal<DbConnection | null>(null)
const [isConnected, setIsConnected] = createSignal(false)
const [people, setPeople] = createSignal<PersonData[]>([])

// Initialize connection
export function useSpacetimeDBInit() {
  createEffect(() => {
    let conn: DbConnection | null = null

    const init = async () => {
      const { DbConnection } = await import("@/module_bindings")

      conn = DbConnection.builder()
        .withUri(HOST)
        .withDatabaseName(DB_NAME)
        .onConnect((conn) => {
          setConnection(conn)
          setIsConnected(true)

          // Set up reactive table callbacks
          conn.db.person.onInsert((_ctx, person) => {
            setPeople((prev) => [...prev, person])
          })
          conn.db.person.onDelete((_ctx, person) => {
            setPeople((prev) => prev.filter((p) => p.name !== person.name))
          })

          // Subscribe to people
          conn
            .subscriptionBuilder()
            .onApplied(() => {
              // Initial data loaded via onInsert callbacks above
            })
            .onError((ctx) => {
              console.error("Subscription error:", ctx.event)
            })
            .subscribe(tables.person)
        })
        .onDisconnect(() => {
          setIsConnected(false)
          setConnection(null)
        })
        .onConnectError((_ctx, error) => {
          console.error("Connection error:", error)
          setIsConnected(false)
        })
        .build()
    }

    init()

    onCleanup(() => {
      const c = connection()
      if (c) {
        c.disconnect()
      }
    })
  })
}

export function useSpacetimeDB() {
  return {
    conn: connection,
    isActive: isConnected,
  }
}

export function useSpacetimeDBPeople() {
  return people
}

export function useReducer(reducerName: "add") {
  return (args: { name: string }) => {
    const conn = connection()
    if (!conn || !isConnected()) return
    conn.reducers.add(args)
  }
}

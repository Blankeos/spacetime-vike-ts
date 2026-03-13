import {
  type Accessor,
  createContext,
  createEffect,
  createSignal,
  type JSX,
  onCleanup,
  onMount,
  useContext,
} from "solid-js"
import type { DbConnection, ErrorContext, SubscriptionEventContext } from "@/module_bindings"
import { DbConnection as DbConnectionClass, reducers, tables as tablesDef } from "@/module_bindings"

const HOST = import.meta.env.SPACETIMEDB_HOST ?? "ws://localhost:3000"
const DB_NAME = import.meta.env.SPACETIMEDB_DB_NAME ?? "vike-ts"
const TOKEN_KEY = `${HOST}/${DB_NAME}/auth_token`

type ConnectionState = {
  connection: Accessor<DbConnection | null>
  isActive: Accessor<boolean>
}

const SpacetimeDBContext = createContext<ConnectionState>({
  connection: () => null,
  isActive: () => false,
})

const [globalConnection, setGlobalConnection] = createSignal<DbConnection | null>(null)
const [globalIsActive, setGlobalIsActive] = createSignal(false)

export type SpacetimeDBProviderProps = {
  children: JSX.Element
  withUri?: string
  withDatabaseName?: string
  withToken?: string
}

export function SpacetimeDBProvider(props: SpacetimeDBProviderProps) {
  onMount(async () => {
    const uri = props.withUri ?? HOST
    const dbName = props.withDatabaseName ?? DB_NAME
    const storedToken = typeof localStorage !== "undefined" ? localStorage.getItem(TOKEN_KEY) : null
    const token = props.withToken ?? storedToken ?? undefined

    DbConnectionClass.builder()
      .withUri(uri)
      .withDatabaseName(dbName)
      .withToken(token)
      .onConnect((conn, _identity, token) => {
        if (typeof localStorage !== "undefined" && token) {
          localStorage.setItem(TOKEN_KEY, token)
        }
        setGlobalConnection(conn)
        setGlobalIsActive(true)
      })
      .onDisconnect(() => {
        setGlobalIsActive(false)
        setGlobalConnection(() => null)
      })
      .onConnectError((_ctx: ErrorContext, err: Error) => {
        console.error("SpacetimeDB connection error:", err)
        setGlobalIsActive(false)
      })
      .build()
  })

  onCleanup(() => {
    globalConnection()?.disconnect()
  })

  const ctx: ConnectionState = {
    connection: globalConnection,
    isActive: globalIsActive,
  }

  return <SpacetimeDBContext.Provider value={ctx}>{props.children}</SpacetimeDBContext.Provider>
}

export function useSpacetimeDB(): ConnectionState {
  return useContext(SpacetimeDBContext)
}

const tableDataCache = new Map<string, Map<string, unknown>>()

function getOrCreateTableCache(tableName: string): Map<string, unknown> {
  if (!tableDataCache.has(tableName)) {
    tableDataCache.set(tableName, new Map())
  }
  return tableDataCache.get(tableName)!
}

export type UseSpacetimeDBQueryResult<T> = [Accessor<T[]>, Accessor<boolean>]

// Accept any query object with accessorName
// biome-ignore lint/suspicious/noExplicitAny: flexible query type
export function useSpacetimeDBQuery<Row = any>(query: {
  accessorName: string
}): UseSpacetimeDBQueryResult<Row> {
  const tableName = query.accessorName

  const [data, setData] = createSignal<Row[]>([])
  const [loading, setLoading] = createSignal(true)
  let subscribed = false

  // Subscribe when connection becomes active
  createEffect(() => {
    if (!globalIsActive() || subscribed) return

    const conn = globalConnection()
    if (!conn) return

    subscribed = true
    const cache = getOrCreateTableCache(tableName)
    // biome-ignore lint/suspicious/noExplicitAny: dynamic table access
    const tableApi = (conn.db as Record<string, any>)[tableName] as {
      onInsert: (cb: (ctx: unknown, row: Row) => void) => void
      onUpdate: (cb: (ctx: unknown, oldRow: Row, newRow: Row) => void) => void
      onDelete: (cb: (ctx: unknown, row: Row) => void) => void
      iter: () => IterableIterator<Row>
    }

    const updateData = () => {
      setData(Array.from(cache.values()) as Row[])
    }

    const rowId = (row: Row): string => JSON.stringify(row)

    tableApi.onInsert((_ctx, row) => {
      cache.set(rowId(row), row)
      updateData()
    })

    tableApi.onUpdate((_ctx, _oldRow, newRow) => {
      cache.set(rowId(newRow), newRow)
      updateData()
    })

    tableApi.onDelete((_ctx, row) => {
      cache.delete(rowId(row))
      updateData()
    })

    conn
      .subscriptionBuilder()
      .onApplied(() => {
        for (const row of tableApi.iter()) {
          cache.set(rowId(row), row)
        }
        updateData()
        setLoading(false)
      })
      .onError((_ctx: SubscriptionEventContext) => {
        console.error("Subscription error")
        setLoading(false)
      })
      // Type cast needed - subscribe accepts query or SQL string
      .subscribe(query as unknown as string)
  })

  return [data, loading]
}

// biome-ignore lint/suspicious/noExplicitAny: generic reducer
export function useReducer<R extends { accessorName: string }>(
  reducerDef: R
): (...args: any[]) => Promise<void> {
  return async (...args: unknown[]) => {
    const conn = globalConnection()
    if (!conn || !globalIsActive()) {
      console.warn("Cannot call reducer: not connected")
      return
    }
    const accessorName = reducerDef.accessorName
    // biome-ignore lint/suspicious/noExplicitAny: dynamic reducer access
    const reducerFn = (conn.reducers as Record<string, (...args: unknown[]) => Promise<void>>)[
      accessorName
    ]
    await reducerFn(...args)
  }
}

export { reducers, tablesDef as tables }

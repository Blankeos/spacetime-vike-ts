import {
  type Accessor,
  createContext,
  createEffect,
  type JSX,
  onCleanup,
  onMount,
  useContext,
} from "solid-js"
import { createStore, produce, reconcile } from "solid-js/store"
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

const [globalState, setGlobalState] = createStore<{
  connection: DbConnection | null
  isActive: boolean
}>({
  connection: null,
  isActive: false,
})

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
        setGlobalState({ connection: conn, isActive: true })
      })
      .onDisconnect(() => {
        setGlobalState({ isActive: false })
        setGlobalState(
          produce((s) => {
            s.connection = null
          })
        )
      })
      .onConnectError((_ctx: ErrorContext, err: Error) => {
        console.error("SpacetimeDB connection error:", err)
        setGlobalState({ isActive: false })
      })
      .build()
  })

  onCleanup(() => {
    globalState.connection?.disconnect()
  })

  const ctx: ConnectionState = {
    connection: () => globalState.connection,
    isActive: () => globalState.isActive,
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

  const [state, setState] = createStore<{ data: Row[]; loading: boolean }>({
    data: [],
    loading: true,
  })
  let subscribed = false

  createEffect(() => {
    if (!globalState.isActive || subscribed) return

    const conn = globalState.connection
    if (!conn) return

    subscribed = true
    // biome-ignore lint/suspicious/noExplicitAny: dynamic table access
    const tableApi = (conn.db as Record<string, any>)[tableName] as {
      onInsert: (cb: (ctx: unknown, row: Row) => void) => void
      onUpdate: (cb: (ctx: unknown, oldRow: Row, newRow: Row) => void) => void
      onDelete: (cb: (ctx: unknown, row: Row) => void) => void
      iter: () => IterableIterator<Row>
    }

    let rows: Row[] = []

    const updateData = () => {
      setState("data", reconcile(rows))
    }

    const rowKey = (row: Row): string => JSON.stringify(row, Object.keys(row as object).sort())

    tableApi.onInsert((_ctx, row) => {
      if (rows.some((r) => rowKey(r) === rowKey(row))) return
      rows.push(row)
      updateData()
    })

    tableApi.onUpdate((_ctx, oldRow, newRow) => {
      const idx = rows.findIndex((r) => rowKey(r) === rowKey(oldRow))
      if (idx !== -1) {
        rows[idx] = newRow
        updateData()
      }
    })

    tableApi.onDelete((_ctx, row) => {
      rows = rows.filter((r) => rowKey(r) !== rowKey(row))
      updateData()
    })

    conn
      .subscriptionBuilder()
      .onApplied(() => {
        rows = Array.from(tableApi.iter())
        updateData()
        setState({ loading: false })
      })
      .onError((_ctx: SubscriptionEventContext) => {
        console.error("Subscription error")
        setState({ loading: false })
      })
      // Type cast needed - subscribe accepts query or SQL string
      .subscribe(query as unknown as string)
  })

  return [() => state.data, () => state.loading]
}

// biome-ignore lint/suspicious/noExplicitAny: generic reducer
export function useReducer<R extends { accessorName: string }>(
  reducerDef: R
): (...args: any[]) => Promise<void> {
  return async (...args: unknown[]) => {
    const conn = globalState.connection
    if (!conn || !globalState.isActive) {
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

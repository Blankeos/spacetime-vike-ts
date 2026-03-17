import { createSignal } from "solid-js"
import { useMetadata } from "vike-metadata-solid"
import {
  reducers,
  tables,
  useReducer,
  useSpacetimeDB,
  useSpacetimeDBQuery,
} from "@/lib/spacetimedb-solid"
import getTitle from "@/utils/get-title"

export default function Page() {
  useMetadata({
    title: getTitle("Home"),
  })

  const [name, setName] = createSignal("")
  const { isActive: connected } = useSpacetimeDB()
  const [people, loading] = useSpacetimeDBQuery(tables.person)
  const addReducer = useReducer(reducers.add)

  const addPerson = (e: Event) => {
    e.preventDefault()
    if (!name().trim() || !connected()) return

    addReducer({ name: name() })
    setName("")
  }

  return (
    <div class="container" style={{ padding: "2rem" }}>
      <h1>SpacetimeDB Vike + Solid App</h1>

      <div style={{ "margin-bottom": "1rem" }}>
        Status:{" "}
        <strong style={{ color: connected() ? "green" : "red" }}>
          {connected() ? "Connected" : "Disconnected"}
        </strong>
      </div>

      <form onSubmit={addPerson} style={{ "margin-bottom": "2rem" }}>
        <input
          type="text"
          placeholder="Enter name"
          value={name()}
          onInput={(e) => setName(e.currentTarget.value)}
          style={{ padding: "0.5rem", "margin-right": "0.5rem" }}
          disabled={!connected()}
        />
        <button type="submit" style={{ padding: "0.5rem 1rem" }} disabled={!connected()}>
          Add Person
        </button>
      </form>

      <div>
        <h2>People ({people().length})</h2>
        {loading() ? (
          <p>Loading...</p>
        ) : people().length === 0 ? (
          <p>No people yet. Add someone above!</p>
        ) : (
          <ul>
            {people().map((person) => (
              <li>
                {person.name}{" "}
                <small style={{ color: "#666" }}>({String(person.id).slice(0, 8)})</small>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

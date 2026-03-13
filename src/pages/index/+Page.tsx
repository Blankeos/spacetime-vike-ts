import { createSignal } from "solid-js"
import { useMetadata } from "vike-metadata-solid"
import { fetchPeople, type PersonData } from "@/lib/spacetimedb-server"
import {
  useReducer,
  useSpacetimeDB,
  useSpacetimeDBInit,
  useSpacetimeDBPeople,
} from "@/lib/spacetimedb-solid"
import getTitle from "@/utils/get-title"

export default function Page() {
  useMetadata({
    title: getTitle("Home"),
  })

  useSpacetimeDBInit()

  const [name, setName] = createSignal("")
  const { isActive: connected } = useSpacetimeDB()
  const people = useSpacetimeDBPeople()
  const addReducer = useReducer("add")

  const addPerson = (e: Event) => {
    e.preventDefault()
    if (!name().trim() || !connected()) return

    addReducer?.({ name: name() })
    setName("")
  }

  return (
    <div class="container" style={{ padding: "2rem" }}>
      <h1>SpacetimeDB Vike + Solid App</h1>

      <div style={{ marginBottom: "1rem" }}>
        Status:{" "}
        <strong style={{ color: connected() ? "green" : "red" }}>
          {connected() ? "Connected" : "Disconnected"}
        </strong>
      </div>

      <form onSubmit={addPerson} style={{ marginBottom: "2rem" }}>
        <input
          type="text"
          placeholder="Enter name"
          value={name()}
          onInput={(e) => setName(e.currentTarget.value)}
          style={{ padding: "0.5rem", marginRight: "0.5rem" }}
          disabled={!connected()}
        />
        <button type="submit" style={{ padding: "0.5rem 1rem" }} disabled={!connected()}>
          Add Person
        </button>
      </form>

      <div>
        <h2>People ({people().length})</h2>
        {people().length === 0 ? (
          <p>No people yet. Add someone above!</p>
        ) : (
          <ul>
            {people().map((person, index) => (
              <li key={index}>{person.name}</li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}

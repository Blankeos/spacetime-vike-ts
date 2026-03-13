import type { FlowProps } from "solid-js"
import { SpacetimeDBProvider } from "@/lib/spacetimedb-solid"

export default function RootLayout(props: FlowProps) {
  return <SpacetimeDBProvider>{props.children}</SpacetimeDBProvider>
}

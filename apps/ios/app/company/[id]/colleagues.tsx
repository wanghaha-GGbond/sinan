import { useLocalSearchParams } from "expo-router"
import { WorkplaceScreen } from "../../../components/WorkplaceScreen"

export default function CompanyColleagues() {
  const { id } = useLocalSearchParams<{ id: string }>()
  return <WorkplaceScreen key={id} id={id} />
}

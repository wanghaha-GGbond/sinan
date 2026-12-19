import { useLocalSearchParams } from "expo-router"
import { CommunityFeed } from "../components/CommunityFeed"

export default function CompanyCommunityScreen() {
  const { companyId, name } = useLocalSearchParams<{ companyId?: string; name?: string }>()
  return <CommunityFeed key={companyId} companyId={companyId} name={name} />
}

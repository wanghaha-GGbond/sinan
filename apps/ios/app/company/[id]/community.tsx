import { useLocalSearchParams } from "expo-router"
import { CommunityFeed } from "../../../components/CommunityFeed"

// The personal following list is already a /community tab. A second visit
// to that same tab replaces its parameters and removes the way back.
export default function FollowedCompanyCommunity() {
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>()
  return <CommunityFeed key={id} companyId={id} name={name} />
}

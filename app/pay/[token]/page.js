import CommitteePay from '@/components/committee/CommitteePay'

export const metadata = { title: 'Committee payment', robots: { index: false, follow: false } }

export default async function Page({ params }) {
  const { token } = await params
  return <CommitteePay token={token}/>
}

import { ApolloClient, HttpLink, InMemoryCache } from '@apollo/client'
import { QueryClient } from '@tanstack/react-query'
import { createTRPCClient, httpBatchLink } from '@trpc/client'
import { createTRPCOptionsProxy } from '@trpc/tanstack-react-query'
import superjson from 'superjson'
import { cacheExchange, Client, fetchExchange } from 'urql'
import type { SuperjsonRouter, TrpcRouter } from '../../api/data/trpc.ts'

export const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: Infinity, refetchOnWindowFocus: false, retry: false } },
})

export const trpc = createTRPCOptionsProxy<TrpcRouter>({
  client: createTRPCClient<TrpcRouter>({ links: [httpBatchLink({ url: '/trpc' })] }),
  queryClient,
})

export const trpcSuperjson = createTRPCOptionsProxy<SuperjsonRouter>({
  client: createTRPCClient<SuperjsonRouter>({ links: [httpBatchLink({ url: '/trpc-superjson', transformer: superjson })] }),
  queryClient,
})

export const apollo = new ApolloClient({ link: new HttpLink({ uri: '/graphql' }), cache: new InMemoryCache() })

export const urql = new Client({ url: '/graphql', exchanges: [cacheExchange, fetchExchange] })

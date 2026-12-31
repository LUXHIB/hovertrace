import { ApolloProvider } from '@apollo/client/react'
import { QueryClientProvider } from '@tanstack/react-query'
import { Provider as UrqlProvider } from 'urql'
import { ApolloOrder } from './ApolloOrder.tsx'
import { apollo, queryClient, urql } from './clients.ts'
import { QueryBasket } from './QueryBasket.tsx'
import { SwrBasket } from './SwrBasket.tsx'
import { TrpcOrder } from './TrpcOrder.tsx'
import { UrqlOrder } from './UrqlOrder.tsx'

export function DataLibraries() {
  return (
    <QueryClientProvider client={queryClient}>
      <ApolloProvider client={apollo}>
        <UrqlProvider value={urql}>
          <QueryBasket />
          <SwrBasket />
          <TrpcOrder />
          <ApolloOrder />
          <UrqlOrder />
        </UrqlProvider>
      </ApolloProvider>
    </QueryClientProvider>
  )
}

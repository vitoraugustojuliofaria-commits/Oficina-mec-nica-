# Oficina Mecânica — App de gestão

App estático em português para gerenciar uma oficina mecânica. Cores: cinza grafite com laranja.

## O que ele faz

- **Painel:** veículos na oficina, aguardando peça, prontos e faturamento do mês, com a lista do que está no pátio.
- **Ordens de serviço:** abrir OS com problema relatado, previsão e km de entrada. Status: aguardando, em serviço, aguardando peça, pronto, entregue, cancelado.
- **Veículos:** cadastro por placa, marca, modelo, ano, cor e km, vinculado ao cliente.
- **Clientes:** nome, telefone e e-mail, com os veículos de cada um.
- **Orçamento:** dentro de cada ordem, lance peças e serviços com quantidade e preço. O app soma peças + mão de obra, aplica o desconto e mostra o total automaticamente.

## Como usar

1. Abra o site publicado (Vercel) ou abra o arquivo `index.html` no navegador.
2. Cadastre um cliente, depois um veículo e, por fim, uma ordem de serviço.
3. Os dados ficam salvos no navegador (localStorage). O app começa vazio — não há dados reais cadastrados.
4. O botão **“Adicionar dados de exemplo”** cria um cliente, veículo e ordem fictícios para testar. Use **“Limpar dados”** para apagar tudo.

## Arquivos

- `index.html` — estrutura do app
- `style.css` — visual (cinza grafite + laranja)
- `app.js` — lógica, cálculo de orçamento e persistência local

## Publicação

Site estático, sem backend. Pode ser publicado na Vercel diretamente a partir deste repositório — não precisa de build nem de variáveis de ambiente.

Repositório: https://github.com/vitoraugustojuliofaria-commits/Oficina-mec-nica-

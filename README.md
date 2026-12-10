# Oficina Mecânica — App de gestão

App estático em português para gerenciar uma oficina mecânica. Cores: cinza grafite com laranja.

## O que ele faz

- **Painel:** veículos na oficina, aguardando peça, prontos e faturamento do mês, com a lista do que está no pátio.
- **Ordens de serviço:** abrir OS com problema relatado, previsão e km de entrada. Status: aguardando, em serviço, aguardando peça, pronto, entregue, cancelado.
- **Veículos:** cadastro por placa, marca, modelo, ano, cor e km, vinculado ao cliente.
- **Clientes:** nome, telefone e e-mail, com os veículos de cada um.
- **Orçamento:** dentro de cada ordem, lance peças e serviços com quantidade e preço. O app soma peças + mão de obra, aplica o desconto e mostra o total automaticamente.

## Instalar no celular (PWA)

O app pode ser instalado como aplicativo no celular, e funciona offline depois da primeira visita:

- **iPhone (Safari):** abra o site, toque em **Compartilhar** e depois em **Adicionar à Tela de Início**. Não há botão de instalação automático no iPhone — é sempre por esse menu.
- **Android (Chrome):** abra o site e toque em **Instalar app** quando o Chrome oferecer, ou no menu ⋮ → **Instalar app** / **Adicionar à tela inicial**.

O ícone do app é um arquivo SVG (`icon.svg`): o conector do GitHub usado para publicar este repositório só aceita arquivos de texto, por isso não foi possível enviar os ícones PNG (192x192 e 512x512) por aqui. Para o selo de instalação ideal no Android, suba os arquivos `icon-192.png` e `icon-512.png` (fundo grafite `#2b2b2e`, chave laranja `#f97316`, letras “OM”) manualmente pela página do repositório no GitHub e ajuste o `manifest.webmanifest` para apontar para eles.

## Como usar

1. Abra o site publicado (Vercel) ou abra o arquivo `index.html` no navegador.
2. Cadastre um cliente, depois um veículo e, por fim, uma ordem de serviço.
3. Os dados ficam salvos no navegador (localStorage). O app começa vazio — não há dados reais cadastrados.
4. O botão **“Adicionar dados de exemplo”** cria um cliente, veículo e ordem fictícios para testar. Use **“Limpar dados”** para apagar tudo.

## Arquivos

- `index.html` — estrutura do app
- `style.css` — visual (cinza grafite + laranja)
- `app.js` — lógica, cálculo de orçamento e persistência local
- `manifest.webmanifest` — manifesto PWA (nome, cores, ícone)
- `sw.js` — service worker (cache do app para uso offline)
- `icon.svg` — ícone do app (grafite + laranja)

## Publicação

Site estático, sem backend. Pode ser publicado na Vercel diretamente a partir deste repositório — não precisa de build nem de variáveis de ambiente.

Repositório: https://github.com/vitoraugustojuliofaria-commits/Oficina-mec-nica-

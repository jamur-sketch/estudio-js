# Estúdio JS · Gestão

Controle financeiro do Estúdio JS (impressão 3D): precificação, produção, estoque, vendas da Shopee e DRE.

## O que o sistema faz

| Tela | Para quê |
|---|---|
| **Produtos** | Ficha de custo de cada peça (filamento, energia, desgaste da impressora, manutenção, falhas, embalagem, outros materiais e seu tempo). Mostra o **preço mínimo** (empata depois das taxas) e o **preço sugerido** (com a margem desejada), na Shopee e na venda direta. |
| **Produção e estoque** | Cada impressão registrada entra no estoque pelo custo de produção. Mostra quantidade, custo médio e valor do estoque. Ajustes para perdas, brindes e uso próprio. |
| **Vendas** | Lançamento manual ou **importação da planilha de pedidos da Shopee**. Cada venda dá baixa no estoque e registra o custo da peça (CMV). |
| **Despesas e receitas** | Anúncios, compras de filamento, equipamentos, retiradas dos sócios… Cada categoria sabe se entra no DRE ou só no caixa. |
| **DRE** | Resultado por mês e por ano: receita bruta → taxas → receita líquida → CMV → lucro bruto → despesas → resultado. Mostra também o caixa do mês. |
| **Configurações** | Preço do kWh, sua hora, taxa de falhas, margem, taxas da Shopee, impressoras, filamentos, embalagens e backup. |

### Como o custo é calculado

Por peça (a impressão da mesa inteira é dividida pelo número de peças que saem nela):

- **Filamento** = gramas × preço por kg ÷ 1000
- **Energia** = consumo (W) ÷ 1000 × horas × R$/kWh
- **Desgaste** = valor da impressora ÷ vida útil (h) × horas
- **Manutenção** = R$/h × horas
- **Falhas** = % de falhas × (filamento + energia + desgaste + manutenção)
- **Embalagem** e **outros materiais** por peça
- **Seu tempo** = R$/h × minutos ÷ 60: entra no preço, **não** no valor do estoque

**Preço mínimo** = (custo total + tarifa fixa) ÷ (1 − comissão − imposto)
**Preço sugerido** = (custo total + tarifa fixa) ÷ (1 − comissão − imposto − margem)
(Respeita o teto da comissão por item, se configurado.)

> As taxas da Shopee mudam com frequência e variam por tipo de conta. Os valores padrão (20% + R$ 4 por item, teto R$ 100) são só um ponto de partida: confira os atuais na Central do Vendedor e ajuste em Configurações.

## Rodar no computador

```bash
npm install
npm run dev
```

Sem configurar nada, o sistema abre em **modo local**: os dados ficam salvos só naquele navegador. Bom para testar, mas faça backup (Configurações > Exportar backup).

## Colocar no ar com banco de dados (Supabase + Vercel)

1. Crie um projeto gratuito em [supabase.com](https://supabase.com).
2. No projeto: **SQL Editor > New query**, cole o conteúdo de `supabase/migrations/0001_init.sql` e clique em **Run**.
3. Em **Project Settings > API**, copie a *Project URL* e a chave *anon public*.
4. Crie o arquivo `.env.local` (veja `.env.example`) com esses dois valores, ou cadastre as mesmas variáveis na Vercel.
5. Abra o sistema e **crie sua conta primeiro**: o primeiro usuário vira membro automaticamente.
6. Para sua esposa: ela cria a conta pela tela de login e você libera no SQL Editor:
   ```sql
   insert into public.members (user_id)
   select id from auth.users where email = 'email-dela@exemplo.com';
   ```
7. Recomendado depois disso: **Authentication > Sign In / Providers > desligar "Allow new users to sign up"**. Assim ninguém mais consegue criar conta.

Na Vercel: *Add New Project*, escolha este repositório, preencha `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` e faça o deploy. Não precisa de outra configuração.

## Importar vendas da Shopee

Central do Vendedor > **Meus Pedidos** > filtre o período > **Exportar** > baixe o `.xlsx` > no sistema, **Vendas > Importar planilha Shopee**.

- As colunas são reconhecidas pelo nome. Se a Shopee mudar algum nome, dá para escolher a coluna certa na própria tela.
- Taxas e frete vêm por pedido. O sistema conta uma vez e divide entre os itens.
- Pedidos já importados são ignorados, então pode importar períodos sobrepostos sem duplicar.
- Use nos produtos o **mesmo SKU** do anúncio para as vendas se ligarem sozinhas ao produto.

## Próximos passos

- Integração automática pela API da Shopee (Open Platform): exige cadastro como desenvolvedor e uma função no servidor para guardar as chaves.
- Controle de carretéis (gramas restantes por filamento).
- Quando abrir MEI: lançar o DAS mensal como despesa de imposto.

## Desenvolvimento

```bash
npm test        # testes dos cálculos e da importação
npm run build   # checagem de tipos + build de produção
```

Stack: React + TypeScript + Vite + Tailwind, Supabase (Postgres + Auth com RLS).

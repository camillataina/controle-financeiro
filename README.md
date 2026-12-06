# Controle Financeiro

Aplicação web com React, Vite, Firebase Authentication e Cloud Firestore.

## Desenvolvimento

```sh
npm install
npm run dev
```

## Firebase

1. No Firebase Console, habilite o provedor **E-mail/senha** em Authentication.
2. Em Authentication > Settings > Authorized domains, inclua o domínio publicado no Netlify. Cadastros precisam confirmar o e-mail; a tela de entrada permite reenviar a confirmação e recuperar a senha.
3. Antes de publicar mudanças de regras, rode os testes do emulador:

   ```sh
   npm run test:rules
   ```

   O Firestore Emulator requer Java instalado.
4. Publique as regras que isolam os documentos pelo UID:

   ```sh
   npx firebase-tools deploy --only firestore:rules --project controle-camilla
   ```

5. Cada cadastro começa com dados vazios. Os registros existentes continuam na conta Firebase que os criou.
6. Os dados da aba Celebr’art, dos resumos e das comparações relacionados a ela são exibidos somente para `camilataina30@gmail.com`.
7. Links de extrato são instantâneos públicos somente dos dados da pessoa escolhida e do acerto líquido entre ela e a conta principal. Links antigos que permitiam acesso ao documento mensal completo são recusados.

## Parcelas e recorrências

Novas compras parceladas guardam `parcelaAtual`, `parcelaTotal` e `mesInicio` em campos próprios; a descrição não é usada como fonte de cálculo. Ao carregar dados antigos, o app converte ocorrências `X/Y` para esses campos e persiste a migração. Despesas fixas continuam nos meses futuros até serem excluídas; parcelas param ao chegar ao total.

## Categorias de despesas

Despesas fixas, compras de crédito e lançamentos de débito/Pix/à vista podem ser classificados em categorias. O Resumo mostra um gráfico de setores com o total por categoria; lançamentos antigos ou sem categoria são agrupados em **Outros**.

## Instalação e notificações

O site publicado no Netlify oferece instalação como PWA em navegadores compatíveis. O cache local contém somente o app-shell e arquivos estáticos, nunca dados financeiros; consultar e sincronizar informações ainda exige conexão. Os lembretes atuais dependem de permissões e do app aberto. Push em segundo plano não está configurado.

A central **Ajuda**, acessível pela interrogação vermelha no cabeçalho, explica o que cadastrar em cada aba, como acompanhar pagamentos e como usar a conciliação, além de reunir orientações de privacidade, instalação e solução de dúvidas.

## Netlify

O `netlify.toml` configura `npm run build` e publica `dist`. Para trocar o endereço `*.netlify.app`, altere o nome do site existente nas configurações do próprio site no Netlify; isso mantém o site e seus deploys, mas o endereço escolhido precisa estar disponível. Depois, inclua o novo domínio em Firebase Authentication > Settings > Authorized domains e publique um novo deploy. O app usa a origem atual automaticamente nos links de confirmação e recuperação de senha.

O deploy automático depende de o site estar conectado ao repositório GitHub correto. Após enviar as alterações para a branch publicada, confirme o deploy de produção no painel do Netlify.

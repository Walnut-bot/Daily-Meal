import { Text, View } from 'react-native';

import { Card, ScreenContainer, SectionHeader } from '@/components/ui';

export default function PrivacyPolicyScreen() {
  return (
    <ScreenContainer>
      <View className="mb-5">
        <Text className="text-xl font-bold text-ink dark:text-white">
          Politique de confidentialité — Daily-Meal
        </Text>
        <Text className="mt-1 text-xs text-ink-muted dark:text-gray-400">
          Dernière mise à jour : 29 décembre 2026
        </Text>
      </View>

      <View className="gap-4">
        <Card>
          <SectionHeader title="1. Données collectées" />
          <Text className="text-sm leading-5 text-ink-muted dark:text-gray-300">
            Daily-Meal enregistre uniquement les données nécessaires au fonctionnement de votre
            espace personnel : adresse e-mail, nom d&apos;affichage, recettes, ingrédients
            personnels, stock alimentaire, plannings de repas, liste de courses et photos de
            recettes que vous choisissez d&apos;ajouter.
          </Text>
        </Card>

        <Card>
          <SectionHeader title="2. Stockage et sécurité" />
          <Text className="text-sm leading-5 text-ink-muted dark:text-gray-300">
            Vos données distantes sont hébergées sur Supabase (région Union européenne) avec
            isolation stricte par compte (Row Level Security). Les jetons de session sont conservés
            dans le coffre chiffré de votre appareil (SecureStore). Pour le mode hors ligne, une
            copie locale SQLite est stockée sur votre téléphone et effacée lors de la déconnexion ou
            de la suppression du compte.
          </Text>
        </Card>

        <Card>
          <SectionHeader title="3. Analyse photo par IA" />
          <Text className="text-sm leading-5 text-ink-muted dark:text-gray-300">
            La fonctionnalité « Scanner mon stock » est entièrement facultative. Aucune photo
            n&apos;est transmise sans votre accord explicite. Les images envoyées transitent via le
            serveur Supabase vers le fournisseur d&apos;IA configuré (Google Gemini ou OpenAI), ne
            sont jamais stockées par Daily-Meal, et chaque ingrédient détecté requiert votre
            validation humaine. Sur l&apos;offre gratuite Google AI Studio, le fournisseur peut
            utiliser les contenus transmis pour améliorer ses services : évitez de photographier des
            visages ou des documents personnels.
          </Text>
        </Card>

        <Card>
          <SectionHeader title="4. Permissions de l'appareil" />
          <Text className="text-sm leading-5 text-ink-muted dark:text-gray-300">
            Daily-Meal demande uniquement l&apos;accès à l&apos;appareil photo et à la galerie
            d&apos;images lorsque vous choisissez de photographier une recette ou votre stock.
            Aucune permission microphone, localisation ou contacts n&apos;est utilisée.
          </Text>
        </Card>

        <Card>
          <SectionHeader title="5. Vos droits & suppression du compte" />
          <Text className="text-sm leading-5 text-ink-muted dark:text-gray-300">
            Vous pouvez modifier votre profil ou supprimer définitivement votre compte et
            l&apos;ensemble de vos données (base de données, photos privées et cache local) à tout
            moment depuis l&apos;écran « Mon profil ».
          </Text>
        </Card>

        <Card>
          <SectionHeader title="6. Partage avec des tiers" />
          <Text className="text-sm leading-5 text-ink-muted dark:text-gray-300">
            Daily-Meal ne vend ni ne partage vos données personnelles à des fins publicitaires ou de
            pistage.
          </Text>
        </Card>

        <Card>
          <SectionHeader title="7. Contact" />
          <Text className="text-sm leading-5 text-ink-muted dark:text-gray-300">
            Éditeur : Daily-Meal{'\n'}
            Pour toute question relative à vos données personnelles ou à la suppression de votre
            compte : assogbamichel437@gmail.com
          </Text>
        </Card>
      </View>
    </ScreenContainer>
  );
}

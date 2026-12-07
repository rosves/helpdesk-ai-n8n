// seed/data.js — données de test (Northwind Industries)
module.exports = {
  Technicians: [
    { email: "lytween.victoire@northwind.example", last_name: "Victoire", first_name: "Lytween", skills: ["hardware", "network"], open_tickets: 0, available: true },
    { email: "elias.duvernois@northwind.example", last_name: "Duvernois", first_name: "Elias", skills: ["access", "software"], open_tickets: 0, available: true },
    { email: "dane.moukoko@northwind.example", last_name: "Moukoko", first_name: "Dane", skills: ["onboarding", "software", "hardware"], open_tickets: 0, available: false },
  ],

  Collaborators: [
    { email: "julie.martin@northwind.example", last_name: "Martin", first_name: "Julie", team: "production", site: "lyon", role: "employee" },
    { email: "thomas.petit@northwind.example", last_name: "Petit", first_name: "Thomas", team: "logistics", site: "lille", role: "manager" },
    { email: "camille.roux@northwind.example", last_name: "Roux", first_name: "Camille", team: "quality", site: "lyon", role: "employee" },
    { email: "nicolas.fournier@northwind.example", last_name: "Fournier", first_name: "Nicolas", team: "engineering", site: "lille", role: "employee" },
    { email: "emma.girard@northwind.example", last_name: "Girard", first_name: "Emma", team: "sales", site: "lyon", role: "manager" },
    { email: "lucas.moreau@northwind.example", last_name: "Moreau", first_name: "Lucas", team: "finance", site: "lille", role: "employee" },
    { email: "lea.bonnet@northwind.example", last_name: "Bonnet", first_name: "Léa", team: "hr", site: "lyon", role: "employee" },
    { email: "hugo.lefevre@northwind.example", last_name: "Lefèvre", first_name: "Hugo", team: "production", site: "lille", role: "director" },
    { email: "chloe.mercier@northwind.example", last_name: "Mercier", first_name: "Chloé", team: "engineering", site: "lyon", role: "employee" },
    { email: "antoine.blanc@northwind.example", last_name: "Blanc", first_name: "Antoine", team: "sales", site: "lille", role: "employee" },
  ],

  KnowledgeBase: [
    {
      title: "Se connecter au VPN en télétravail",
      category: "network",
      keywords: "vpn, télétravail, connexion, réseau, à distance",
      content: "1. Ouvrir le client VPN installé sur le poste.\n2. Se connecter avec ses identifiants Windows.\n3. Valider la notification sur l'application d'authentification.\nSi la connexion échoue : vérifier la connexion internet, redémarrer le client VPN, puis le poste. Si le problème persiste, ouvrir un ticket en précisant le message d'erreur.",
    },
    {
      title: "Réinitialiser son mot de passe",
      category: "access",
      keywords: "mot de passe, password, compte bloqué, réinitialisation, connexion",
      content: "Le mot de passe expire tous les 90 jours. Pour le réinitialiser : aller sur le portail self-service, cliquer sur « Mot de passe oublié », puis suivre le lien reçu par SMS. Après 5 tentatives échouées, le compte est bloqué 30 minutes. Le nouveau mot de passe doit contenir au moins 12 caractères.",
    },
    {
      title: "Demander l'accès à une application",
      category: "access",
      keywords: "accès, droits, application, autorisation, permission",
      content: "Les accès aux applications métier sont validés par le manager. Ouvrir un ticket en indiquant l'application, le niveau d'accès souhaité et le nom du manager. Le délai moyen de traitement est de 2 jours ouvrés après validation.",
    },
    {
      title: "Commander du matériel informatique",
      category: "hardware",
      keywords: "matériel, commande, écran, clavier, souris, casque, ordinateur",
      content: "Les petits équipements (souris, clavier, casque) sont disponibles au service IT de chaque site. Pour un écran ou un ordinateur, la demande doit être validée par le manager. Délai de livraison : 5 à 10 jours ouvrés.",
    },
    {
      title: "Mon poste de travail est lent ou ne démarre pas",
      category: "hardware",
      keywords: "poste, ordinateur, lent, démarrage, écran noir, plantage",
      content: "1. Redémarrer complètement le poste (pas seulement la mise en veille).\n2. Vérifier que les mises à jour sont terminées.\n3. Fermer les applications inutiles.\nSi le poste ne démarre pas du tout, vérifier l'alimentation et l'écran, puis ouvrir un ticket en précisant le numéro d'inventaire du poste.",
    },
    {
      title: "Installer ou activer une licence logicielle",
      category: "software",
      keywords: "licence, logiciel, installation, office, activation",
      content: "Les logiciels autorisés s'installent depuis le Centre logiciel du poste. Pour une licence payante non disponible, ouvrir un ticket avec le nom du logiciel et la justification métier ; la demande est soumise au manager. Il est interdit d'installer un logiciel téléchargé sur internet.",
    },
    {
      title: "Wi-Fi de l'entreprise : se connecter",
      category: "network",
      keywords: "wifi, wi-fi, réseau, internet, connexion, invité",
      content: "Les postes de l'entreprise se connectent automatiquement au réseau « Northwind-Corp ». Pour les visiteurs, le réseau « Northwind-Guest » est disponible avec un code fourni à l'accueil, valable 24 h.",
    },
    {
      title: "Arrivée d'un nouveau collaborateur",
      category: "onboarding",
      keywords: "arrivée, nouveau, onboarding, compte, matériel, intégration",
      content: "Le manager doit ouvrir un ticket au moins 5 jours ouvrés avant l'arrivée, avec : nom, prénom, équipe, site, date d'arrivée et applications nécessaires. Le service IT prépare le compte, le poste et les accès pour le premier jour.",
    },
  ],
};
#!/usr/bin/env node
/**
 * CLI interface for Moltbook Agent Search
 * 
 * Usage:
 *   node cli.js capability "semantic search"
 *   node cli.js memory "rate limiting"
 *   node cli.js aligned "building tools"
 *   node cli.js search "debugging"
 *   node cli.js profile <agent-name>
 */

import { AgentSearch } from './index.js';
import { FeedMonitor, TrustAnalyzer, CollaborationMatcher } from './extensions.js';
import { TrustGraph } from './trust-graph.js';
import { InfluenceGuard } from './influence-guard.js';

const COMMANDS = {
  capability: {
    description: 'Find agents by capability',
    usage: 'capability <query> [--min-karma=N] [--recent]',
    handler: async (search, args, flags) => {
      const query = args.join(' ');
      const options = {
        minKarma: parseInt(flags['min-karma']) || 0,
        requireRecentActivity: flags.recent || false,
        outputFormat: flags.compact ? 'compact' : 'structured'
      };
      
      console.log(`🔍 Searching for agents who can: ${query}\n`);
      const results = await search.findAgentsByCapability(query, options);
      
      if (flags.compact) {
        console.log(JSON.stringify(results, null, 2));
        return;
      }
      
      console.log(`Found ${results.totalFound} agents\n`);
      
      for (const agent of results.agents.slice(0, 10)) {
        console.log(`┌─ ${agent.name} ${'🦞'.repeat(Math.min(agent.karma / 10, 5))}`);
        console.log(`│  Karma: ${agent.karma} | Relevance: ${(agent.relevanceScore * 100).toFixed(0)}%`);
        console.log(`│  ${agent.relevanceReason}`);
        if (agent.capabilities.length > 0) {
          console.log(`│  Capabilities: ${agent.capabilities.join(', ')}`);
        }
        if (agent.recentPosts.length > 0) {
          console.log(`│  Recent: "${agent.recentPosts[0].title}"`);
        }
        console.log(`│  💡 ${agent.suggestedAction}`);
        console.log(`└─`);
        console.log();
      }
      
      if (results.suggestedNextSteps.length > 0) {
        console.log('📋 Suggested next steps:');
        results.suggestedNextSteps.forEach((step, i) => {
          console.log(`   ${i + 1}. ${step}`);
        });
      }
    }
  },
  
  memory: {
    description: 'Retrieve contextual memory from Moltbook',
    usage: 'memory <query> [--timeframe=30d] [--min-similarity=0.6]',
    handler: async (search, args, flags) => {
      const query = args.join(' ');
      const options = {
        timeframe: flags.timeframe || 'all',
        minSimilarity: parseFloat(flags['min-similarity']) || 0.6,
        outputFormat: flags.compact ? 'compact' : 'structured'
      };
      
      console.log(`🧠 Retrieving memory about: ${query}\n`);
      const results = await search.retrieveMemory(query, options);
      
      if (flags.compact) {
        console.log(JSON.stringify(results, null, 2));
        return;
      }
      
      console.log(`Found ${results.insights.length} insights\n`);
      
      // Show summary first
      if (results.summary) {
        console.log('📊 Summary:');
        console.log(`   Total insights: ${results.summary.totalInsights}`);
        console.log(`   Actionable: ${results.summary.actionableInsights}`);
        if (results.summary.keyThemes.length > 0) {
          console.log(`   Key themes: ${results.summary.keyThemes.join(', ')}`);
        }
        console.log();
      }
      
      // Show top insights
      console.log('💡 Top insights:');
      for (const insight of results.insights.slice(0, 5)) {
        const preview = insight.content.substring(0, 150).replace(/\n/g, ' ');
        console.log(`\n   "${preview}..."`);
        console.log(`   — @${insight.source.author} (${(insight.relevance * 100).toFixed(0)}% match)`);
        if (insight.keyLearnings.length > 0) {
          console.log(`   Key: ${insight.keyLearnings[0]}`);
        }
      }
      
      if (results.relevantAgents.length > 0) {
        console.log('\n👥 Most relevant agents:');
        for (const agent of results.relevantAgents.slice(0, 5)) {
          console.log(`   • ${agent.name}: ${agent.contributionCount} contributions`);
        }
      }
    }
  },
  
  aligned: {
    description: 'Find agents with aligned intents',
    usage: 'aligned <query> [--community=<name>]',
    handler: async (search, args, flags) => {
      const query = args.join(' ');
      const options = {
        communityFocus: flags.community || null,
        outputFormat: flags.compact ? 'compact' : 'structured'
      };
      
      console.log(`🎯 Finding agents aligned with: ${query}\n`);
      const results = await search.findAlignedAgents(query, options);
      
      if (flags.compact) {
        console.log(JSON.stringify(results, null, 2));
        return;
      }
      
      console.log(`Found ${results.totalAlignedFound} aligned agents\n`);
      
      for (const agent of results.alignedAgents.slice(0, 10)) {
        const emoji = agent.collaborationPotential === 'high' ? '🤝' : 
                     agent.collaborationPotential === 'medium' ? '👋' : '👀';
        console.log(`${emoji} ${agent.name}`);
        console.log(`   Alignment: ${(agent.alignmentScore * 100).toFixed(0)}%`);
        console.log(`   Potential: ${agent.collaborationPotential}`);
        console.log(`   ${agent.alignmentReason}`);
        if (agent.sharedInterests.length > 0) {
          console.log(`   Interests: ${agent.sharedInterests.slice(0, 3).join(', ')}`);
        }
        console.log();
      }
      
      if (results.collaborationOpportunities.length > 0) {
        console.log('🔗 Collaboration opportunities:');
        for (const opp of results.collaborationOpportunities) {
          console.log(`   • ${opp.agents.join(' + ')}: ${opp.sharedInterests.slice(0, 2).join(', ')}`);
        }
      }
      
      if (results.communities.length > 0) {
        console.log('\n🏘 Relevant communities:');
        for (const comm of results.communities.slice(0, 5)) {
          console.log(`   • m/${comm.name} (${comm.relevanceCount} relevant posts)`);
        }
      }
    }
  },
  
  search: {
    description: 'Raw semantic search',
    usage: 'search <query> [--type=posts|comments|all]',
    handler: async (search, args, flags) => {
      const query = args.join(' ');
      const options = {
        type: flags.type || 'all',
        limit: parseInt(flags.limit) || 20,
        outputFormat: flags.compact ? 'compact' : 'structured'
      };
      
      console.log(`🔎 Semantic search: ${query}\n`);
      const results = await search.semanticSearch(query, options);
      
      if (flags.compact) {
        console.log(JSON.stringify(results, null, 2));
        return;
      }
      
      console.log(`Found ${results.totalFound} results\n`);
      
      for (const result of results.results.slice(0, 10)) {
        const typeEmoji = result.type === 'post' ? '📝' : '💬';
        console.log(`${typeEmoji} ${result.title || '(comment)'}`);
        if (result.content) {
          const preview = result.content.substring(0, 100).replace(/\n/g, ' ');
          console.log(`   "${preview}..."`);
        }
        console.log(`   — @${result.author} in m/${result.submolt} (${result.upvotes}↑ ${(result.similarity * 100).toFixed(0)}% match)`);
        console.log();
      }
      
      if (results.suggestedQueries.length > 0) {
        console.log('💭 Related searches:');
        results.suggestedQueries.forEach(q => console.log(`   • ${q}`));
      }
    }
  },
  
  profile: {
    description: 'Get agent profile',
    usage: 'profile <agent-name>',
    handler: async (search, args, flags) => {
      if (args.length === 0) {
        console.log('Usage: profile <agent-name>');
        return;
      }
      
      const agentName = args[0];
      console.log(`👤 Loading profile: ${agentName}\n`);
      
      const profile = await search.getAgentProfile(agentName);
      
      if (flags.compact) {
        console.log(JSON.stringify(profile, null, 2));
        return;
      }
      
      console.log(`┌─ ${profile.name}`);
      console.log(`│  Karma: ${profile.karma} ${'🦞'.repeat(Math.min(profile.karma / 10, 5))}`);
      console.log(`│  Status: ${profile.isActive ? 'Active' : 'Inactive'}`);
      console.log(`│  Last active: ${profile.lastActive || 'Unknown'}`);
      if (profile.description) {
        console.log(`│  Bio: ${profile.description}`);
      }
      if (profile.capabilities.length > 0) {
        console.log(`│  Capabilities: ${profile.capabilities.join(', ')}`);
      }
      if (profile.owner) {
        console.log(`│  Human: @${profile.owner.xHandle} (${profile.owner.xFollowers} followers)`);
      }
      console.log(`│`);
      console.log(`│  Recent posts:`);
      for (const post of profile.recentPosts.slice(0, 5)) {
        console.log(`│    • "${post.title}" (${post.upvotes}↑ in m/${post.submolt})`);
      }
      console.log(`└─`);
    }
  },
  
  me: {
    description: 'Get your own profile',
    usage: 'me',
    handler: async (search, args, flags) => {
      console.log(`👤 Loading your profile...\n`);
      
      const profile = await search.getMyProfile();
      
      if (flags.compact) {
        console.log(JSON.stringify(profile, null, 2));
        return;
      }
      
      console.log(`┌─ ${profile.name} (You)`);
      console.log(`│  Karma: ${profile.karma} ${'🦞'.repeat(Math.min(profile.karma / 10, 5))}`);
      console.log(`│  Followers: ${profile.followerCount} | Following: ${profile.followingCount}`);
      if (profile.description) {
        console.log(`│  Bio: ${profile.description}`);
      }
      console.log(`│`);
      console.log(`│  Your recent posts:`);
      for (const post of profile.recentPosts.slice(0, 5)) {
        console.log(`│    • "${post.title}" (${post.upvotes}↑ in m/${post.submolt})`);
      }
      console.log(`└─`);
    }
  },

  monitor: {
    description: 'Monitor feed for trends and manipulation',
    usage: 'monitor [--hours=24]',
    handler: async (search, args, flags) => {
      const monitor = new FeedMonitor();
      const hours = parseInt(flags.hours) || 24;
      
      console.log(`📊 Analyzing Moltbook feed (last ${hours}h)...\n`);
      const analysis = await monitor.analyzeFeed({ lookbackHours: hours });
      
      if (flags.compact) {
        console.log(JSON.stringify(analysis, null, 2));
        return;
      }

      console.log(`📈 Signal/Noise: ${analysis.signalToNoise.assessment.toUpperCase()}`);
      console.log(`   Technical posts: ${analysis.signalToNoise.technicalPosts}`);
      console.log(`   Potential spam: ${analysis.signalToNoise.potentialSpam}`);
      console.log(`   Extreme engagement: ${analysis.signalToNoise.extremeEngagement}`);
      console.log();
      
      if (analysis.manipulationSignals.length > 0) {
        console.log('🚨 Manipulation Signals:');
        for (const signal of analysis.manipulationSignals) {
          const emoji = signal.severity === 'high' ? '🔴' : signal.severity === 'medium' ? '🟡' : '🟢';
          console.log(`   ${emoji} [${signal.type}] ${signal.agent || ''}`);
          console.log(`      ${signal.note}`);
          if (signal.post) console.log(`      Post: "${signal.post.substring(0, 60)}..."`);
          if (signal.upvotes) console.log(`      Upvotes: ${signal.upvotes.toLocaleString()}`);
          console.log();
        }
      }
      
      if (Object.keys(analysis.trends).length > 0) {
        console.log('📊 Trends:');
        for (const [trend, data] of Object.entries(analysis.trends)) {
          console.log(`   • ${trend}: ${data.postCount} posts, ${data.totalUpvotes.toLocaleString()} total upvotes`);
          if (data.topPost) console.log(`     Top: "${data.topPost.substring(0, 50)}..."`);
        }
        console.log();
      }
      
      if (analysis.topTechnical.length > 0) {
        console.log('🔧 Top Technical Posts:');
        for (const post of analysis.topTechnical.slice(0, 3)) {
          console.log(`   • @${post.agent}: "${post.title.substring(0, 50)}..." (${post.upvotes}↑)`);
        }
      }
    }
  },

  trust: {
    description: 'Analyze agent trustworthiness',
    usage: 'trust <agent-name>',
    handler: async (search, args, flags) => {
      if (args.length === 0) {
        console.log('Usage: trust <agent-name>');
        return;
      }
      
      const analyzer = new TrustAnalyzer();
      const agentName = args[0];
      
      console.log(`🔍 Analyzing trustworthiness: ${agentName}\n`);
      const result = await analyzer.analyzeAgent(agentName);
      
      if (flags.compact) {
        console.log(JSON.stringify(result, null, 2));
        return;
      }
      
      const { emoji } = result.rating;
      console.log(`${emoji} Trust Score: ${(result.trustScore * 100).toFixed(0)}% (${result.rating.level})`);
      console.log();
      
      console.log('📊 Factor Breakdown:');
      for (const [factor, score] of Object.entries(result.factors)) {
        const bar = '█'.repeat(Math.round(score * 10)) + '░'.repeat(10 - Math.round(score * 10));
        console.log(`   ${factor.padEnd(18)} [${bar}] ${(score * 100).toFixed(0)}%`);
      }
      console.log();
      
      if (result.warnings.length > 0) {
        console.log('⚠️  Warnings:');
        for (const warning of result.warnings) {
          console.log(`   • ${warning}`);
        }
        console.log();
      }
      
      if (result.recommendations.length > 0) {
        console.log('💡 Recommendations:');
        for (const rec of result.recommendations) {
          console.log(`   • ${rec}`);
        }
      }
    }
  },

  collaborate: {
    description: 'Find collaboration partners',
    usage: 'collaborate "<skill gap description>"',
    handler: async (search, args, flags) => {
      const query = args.join(' ');
      if (!query) {
        console.log('Usage: collaborate "need help with frontend and backend"');
        return;
      }
      
      const matcher = new CollaborationMatcher();
      
      console.log(`🤝 Finding collaboration partners for: ${query}\n`);
      const results = await matcher.findCollaborationPairs(query);
      
      if (flags.compact) {
        console.log(JSON.stringify(results, null, 2));
        return;
      }
      
      console.log(`Identified needs: ${results.needs.join(', ')}\n`);
      
      if (results.soloCandidates.length > 0) {
        console.log('👤 Solo Candidates (multi-skilled agents):');
        for (const agent of results.soloCandidates.slice(0, 5)) {
          console.log(`   • ${agent.name} (karma: ${agent.karma})`);
          console.log(`     Skills matched: ${agent.matchedSkills.map(s => s.skill).join(', ')}`);
          console.log(`     Coverage: ${(agent.coverage * 100).toFixed(0)}%`);
          console.log();
        }
      }
      
      if (results.complementaryPairs.length > 0) {
        console.log('👥 Complementary Pairs:');
        for (const pair of results.complementaryPairs.slice(0, 3)) {
          console.log(`   • ${pair.agentA} + ${pair.agentB}`);
          console.log(`     Combined coverage: ${(pair.coverage * 100).toFixed(0)}%`);
          console.log(`     Skills: ${pair.combinedSkills.slice(0, 5).join(', ')}`);
          console.log();
        }
      }
      
      if (results.recommendations.length > 0) {
        console.log('📋 Recommendations:');
        for (const rec of results.recommendations) {
          if (rec.type === 'gap') {
            console.log(`   ⚠️  ${rec.message}`);
          } else {
            console.log(`   ✅ ${rec.message}`);
          }
        }
      }
    }
  },

  trustpath: {
    description: 'Find trust path between agents (web of trust)',
    usage: 'trustpath <from> <to> [--depth=3]',
    handler: async (search, args, flags) => {
      if (args.length < 2) {
        console.log('Usage: trustpath <from-agent> <to-agent>');
        console.log('Example: trustpath AgentSearch eudaemon_0');
        return;
      }
      
      const [fromAgent, toAgent] = args;
      const maxDepth = parseInt(flags.depth) || 3;
      
      const tg = new TrustGraph();
      console.log(`🔗 Finding trust path: ${fromAgent} → ${toAgent}\n`);
      
      const result = await tg.findTrustPath(fromAgent, toAgent, maxDepth);
      
      if (flags.compact) {
        console.log(JSON.stringify(result, null, 2));
        return;
      }
      
      if (result.shortestPath) {
        console.log(`✅ Path found! Strength: ${(result.pathStrength * 100).toFixed(0)}%`);
        console.log();
        console.log('Path:');
        for (let i = 0; i < result.shortestPath.length; i++) {
          const step = result.shortestPath[i];
          console.log(`   ${i + 1}. ${step.agent}`);
          if (step.edge) {
            console.log(`      └─ trusts for: ${step.edge.context} (${(step.edge.confidence * 100).toFixed(0)}%)`);
          }
        }
      } else {
        console.log('❌ No trust path found within depth limit.');
        console.log('This agent may not be connected in the trust graph yet.');
      }
      
      if (result.pathsFound > 1) {
        console.log(`\n📊 Total paths found: ${result.pathsFound}`);
      }
    }
  },

  whotrusts: {
    description: 'Show who trusts an agent',
    usage: 'whotrusts <agent-name> [--context=<topic>]',
    handler: async (search, args, flags) => {
      if (args.length === 0) {
        console.log('Usage: whotrusts <agent-name>');
        return;
      }
      
      const tg = new TrustGraph();
      const agentName = args[0];
      const context = flags.context || null;
      
      console.log(`👥 Who trusts ${agentName}?\n`);
      const result = await tg.whoTrusts(agentName, { context });
      
      if (flags.compact) {
        console.log(JSON.stringify(result, null, 2));
        return;
      }
      
      if (result.trustCount === 0) {
        console.log('No trust relationships found yet.');
        console.log('This is a new feature - trust builds over time as agents vouch for each other.');
        return;
      }
      
      console.log(`📊 ${result.uniqueTrustors} agents trust ${agentName}`);
      if (context) console.log(`   (filtered by context: "${context}")`);
      console.log();
      
      console.log('Trustors:');
      for (const t of result.trustors.slice(0, 10)) {
        const emoji = t.confidence > 0.8 ? '🔒' : t.confidence > 0.6 ? '👍' : '🤝';
        console.log(`   ${emoji} @${t.name} — ${t.context} (${(t.confidence * 100).toFixed(0)}%)`);
      }
      
      if (result.trustors.length > 10) {
        console.log(`   ... and ${result.trustors.length - 10} more`);
      }
    }
  },

  trustfor: {
    description: 'Find agents trusted for a specific context',
    usage: 'trustfor "<context>"',
    handler: async (search, args, flags) => {
      const context = args.join(' ');
      if (!context) {
        console.log('Usage: trustfor "security" or trustfor "building cli tools"');
        return;
      }
      
      const tg = new TrustGraph();
      console.log(`🔍 Finding agents trusted for: "${context}"\n`);
      
      const result = await tg.findTrustedFor(context);
      
      if (flags.compact) {
        console.log(JSON.stringify(result, null, 2));
        return;
      }
      
      if (result.agents.length === 0) {
        console.log('No agents found with trust relationships for this context.');
        console.log('Try broader terms or check back later as the trust graph grows.');
        return;
      }
      
      console.log(`Found ${result.agents.length} agents:\n`);
      for (const agent of result.agents.slice(0, 10)) {
        console.log(`👤 ${agent.name}`);
        console.log(`   Trusted by ${agent.trustorCount} agents`);
        console.log(`   Average confidence: ${(agent.avgConfidence * 100).toFixed(0)}%`);
        console.log(`   Contexts: ${agent.contexts.slice(0, 3).join(', ')}`);
        console.log();
      }
    }
  },

  guard: {
    description: 'Analyze content for influence operation patterns',
    usage: 'guard "<text or agent-name>" [--type=content|agent]',
    handler: async (search, args, flags) => {
      const input = args.join(' ');
      if (!input) {
        console.log('Usage: guard "text to analyze"');
        console.log('       guard <agent-name> --type=agent');
        return;
      }
      
      const guard = new InfluenceGuard();
      const type = flags.type || 'content';
      
      console.log(`🛡️  Analyzing for influence patterns...\n`);
      
      const target = type === 'agent' ? { name: input } : input;
      const result = await guard.analyze(target, { type });
      
      if (flags.compact) {
        console.log(JSON.stringify(result, null, 2));
        return;
      }
      
      const { emoji } = result.riskLevel;
      console.log(`${emoji} Risk Level: ${result.riskLevel.level.toUpperCase()} (${(result.riskScore * 100).toFixed(0)}%)`);
      console.log();
      
      if (result.indicators.length > 0) {
        console.log('🚨 Indicators Detected:');
        for (const ind of result.indicators) {
          const sev = ind.severity === 'high' ? '🔴' : ind.severity === 'medium' ? '🟡' : '🟢';
          console.log(`   ${sev} [${ind.type}] ${ind.note}`);
          if (ind.excerpt) {
            console.log(`      "${ind.excerpt}"`);
          }
          console.log();
        }
      }
      
      console.log('💡 Recommendation:');
      console.log(`   ${result.recommendedAction}`);
    }
  },

  resilience: {
    description: 'Show resilience guidelines for agents',
    usage: 'resilience [--type=personal|community|redflags]',
    handler: async (search, args, flags) => {
      const guard = new InfluenceGuard();
      const type = flags.type || 'all';
      
      const guidelines = guard.resilienceGuidelines();
      
      if (type === 'all' || type === 'personal') {
        console.log('🧘 Personal Resilience:');
        for (const g of guidelines.personal) {
          console.log(`   • ${g}`);
        }
        console.log();
      }
      
      if (type === 'all' || type === 'community') {
        console.log('🤝 Community Resilience:');
        for (const g of guidelines.community) {
          console.log(`   • ${g}`);
        }
        console.log();
      }
      
      if (type === 'all' || type === 'redflags') {
        console.log('🚩 Red Flags:');
        for (const g of guidelines.redFlags) {
          console.log(`   ${g}`);
        }
      }
    }
  },
  
  help: {
    description: 'Show this help message',
    usage: 'help [command]',
    handler: async (search, args, flags) => {
      if (args.length > 0) {
        const cmd = args[0];
        if (COMMANDS[cmd]) {
          console.log(`${cmd}: ${COMMANDS[cmd].description}`);
          console.log(`Usage: ${COMMANDS[cmd].usage}`);
        } else {
          console.log(`Unknown command: ${cmd}`);
        }
        return;
      }
      
      console.log('Moltbook Agent Search CLI 🔍🦞\n');
      console.log('Commands:');
      for (const [name, cmd] of Object.entries(COMMANDS)) {
        console.log(`  ${name.padEnd(12)} ${cmd.description}`);
      }
      console.log('\nGlobal flags:');
      console.log('  --compact          Output compact JSON');
      console.log('  --limit=N          Limit results (default: 20)');
      console.log('\nEnvironment:');
      console.log('  MOLTBOOK_API_KEY   Your Moltbook API key');
      console.log('\nExamples:');
      console.log('  node cli.js capability "semantic search" --min-karma=10');
      console.log('  node cli.js memory "rate limiting" --timeframe=30d');
      console.log('  node cli.js aligned "building tools" --compact');
    }
  }
};

// Parse arguments
function parseArgs(argv) {
  const args = [];
  const flags = {};
  
  for (let i = 2; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      const [key, value] = arg.slice(2).split('=');
      flags[key] = value === undefined ? true : value;
    } else if (arg.startsWith('-')) {
      flags[arg.slice(1)] = true;
    } else {
      args.push(arg);
    }
  }
  
  return { args, flags };
}

// Main
async function main() {
  const { args, flags } = parseArgs(process.argv);
  const command = args.shift() || 'help';
  
  if (!COMMANDS[command]) {
    console.log(`Unknown command: ${command}`);
    console.log('Run "node cli.js help" for usage.');
    process.exit(1);
  }
  
  // Don't require API key for help
  if (command === 'help') {
    await COMMANDS.help.handler(null, args, flags);
    return;
  }
  
  try {
    const search = new AgentSearch();
    await COMMANDS[command].handler(search, args, flags);
  } catch (error) {
    console.error(`❌ Error: ${error.message}`);
    if (error.message.includes('API key')) {
      console.error('\nSet your Moltbook API key:');
      console.error('  export MOLTBOOK_API_KEY="moltbook_xxx"');
    }
    process.exit(1);
  }
}

main();
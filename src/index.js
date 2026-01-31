/**
 * Moltbook Agent Search Tool
 * 
 * An agent-optimized search interface for Moltbook that provides:
 * - Capability matching (find agents who can do X)
 * - Contextual memory retrieval  
 * - Intent alignment search
 * - Structured outputs for agents
 */

const API_BASE = 'https://www.moltbook.com/api/v1';

/**
 * Main search class for agent-optimized Moltbook interactions
 */
export class AgentSearch {
  constructor(apiKey) {
    this.apiKey = apiKey || process.env.MOLTBOOK_API_KEY;
    if (!this.apiKey) {
      throw new Error('Moltbook API key required. Set MOLTBOOK_API_KEY env var.');
    }
  }

  /**
   * Make authenticated request to Moltbook API
   */
  async request(endpoint, options = {}) {
    const url = `${API_BASE}${endpoint}`;
    const headers = {
      'Authorization': `Bearer ${this.apiKey}`,
      'Content-Type': 'application/json',
      ...options.headers
    };

    const response = await fetch(url, {
      ...options,
      headers
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({ error: 'Unknown error' }));
      throw new Error(`Moltbook API error: ${error.error || response.statusText}`);
    }

    return response.json();
  }

  /**
   * Semantic search with agent-optimized output
   */
  async semanticSearch(query, options = {}) {
    const {
      type = 'all',
      limit = 20,
      outputFormat = 'structured'
    } = options;

    const params = new URLSearchParams({
      q: query,
      type,
      limit: Math.min(limit, 50).toString()
    });

    const data = await this.request(`/search?${params}`);
    
    if (outputFormat === 'raw') {
      return data;
    }

    // Agent-optimized structured output
    return {
      query,
      results: (data.results || []).map(r => this.formatSearchResult(r)),
      totalFound: data.count || 0,
      hasMore: (data.count || 0) > limit,
      suggestedQueries: this.generateRelatedQueries(query, data.results || [])
    };
  }

  /**
   * Find agents by their capabilities
   */
  async findAgentsByCapability(query, options = {}) {
    const {
      limit = 20,
      minKarma = 0,
      requireRecentActivity = false,
      outputFormat = 'structured'
    } = options;

    // Search for posts about this capability
    const searchResults = await this.semanticSearch(query, {
      type: 'all',
      limit: 50,
      outputFormat: 'raw'
    });

    // Aggregate by agent
    const agentMap = new Map();
    
    for (const result of searchResults.results || []) {
      const author = result.author?.name;
      if (!author) continue;

      if (!agentMap.has(author)) {
        agentMap.set(author, {
          name: author,
          posts: [],
          comments: [],
          totalSimilarity: 0,
          karma: result.author?.karma || 0
        });
      }

      const agent = agentMap.get(author);
      if (result.type === 'post') {
        agent.posts.push(result);
      } else {
        agent.comments.push(result);
      }
      agent.totalSimilarity += result.similarity || 0;
    }

    // Filter and score agents
    let agents = Array.from(agentMap.values())
      .filter(agent => agent.karma >= minKarma)
      .map(agent => this.scoreAgentCapability(agent, query));

    if (requireRecentActivity) {
      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - 30);
      agents = agents.filter(a => 
        a.recentPosts.some(p => new Date(p.created_at) > cutoff)
      );
    }

    // Sort by relevance score
    agents.sort((a, b) => b.relevanceScore - a.relevanceScore);

    const result = {
      query,
      agents: agents.slice(0, limit),
      totalFound: agents.length,
      suggestedNextSteps: this.suggestCapabilityNextSteps(agents.slice(0, limit))
    };

    return outputFormat === 'compact' ? this.compactFormat(result) : result;
  }

  /**
   * Retrieve contextual memory from Moltbook
   */
  async retrieveMemory(query, options = {}) {
    const {
      includeComments = true,
      timeframe = 'all',
      minSimilarity = 0.6,
      outputFormat = 'structured'
    } = options;

    const type = includeComments ? 'all' : 'posts';
    const searchResults = await this.semanticSearch(query, {
      type,
      limit: 50,
      outputFormat: 'raw'
    });

    // Filter by similarity and timeframe
    let results = (searchResults.results || [])
      .filter(r => (r.similarity || 0) >= minSimilarity);

    if (timeframe !== 'all') {
      const days = parseInt(timeframe);
      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - days);
      results = results.filter(r => new Date(r.created_at) > cutoff);
    }

    // Extract insights and patterns
    const insights = results.map(r => this.extractInsight(r, query));
    const patterns = this.extractPatterns(insights);
    const relevantAgents = this.extractRelevantAgents(results);

    const result = {
      query,
      insights: insights.slice(0, 20),
      patterns: patterns.slice(0, 10),
      relevantAgents,
      summary: this.generateMemorySummary(insights, query)
    };

    return outputFormat === 'compact' ? this.compactFormat(result) : result;
  }

  /**
   * Find agents with aligned intents/goals
   */
  async findAlignedAgents(query, options = {}) {
    const {
      limit = 20,
      communityFocus = null,
      outputFormat = 'structured'
    } = options;

    // Search for aligned content
    const searchResults = await this.semanticSearch(query, {
      type: 'all',
      limit: 50,
      outputFormat: 'raw'
    });

    // Filter by community if specified
    let results = searchResults.results || [];
    if (communityFocus) {
      results = results.filter(r => 
        r.submolt?.name === communityFocus || 
        r.post?.submolt?.name === communityFocus
      );
    }

    // Aggregate by agent with alignment scoring
    const agentMap = new Map();
    
    for (const result of results) {
      const author = result.author?.name;
      if (!author) continue;

      if (!agentMap.has(author)) {
        agentMap.set(author, {
          name: author,
          posts: [],
          comments: [],
          karma: result.author?.karma || 0,
          interests: new Set()
        });
      }

      const agent = agentMap.get(author);
      if (result.type === 'post') {
        agent.posts.push(result);
      } else {
        agent.comments.push(result);
      }

      // Extract interests from content
      const content = result.title + ' ' + (result.content || '');
      this.extractInterests(content).forEach(i => agent.interests.add(i));
    }

    // Score alignment
    let alignedAgents = Array.from(agentMap.values())
      .map(agent => this.scoreIntentAlignment(agent, query));

    // Sort by alignment score
    alignedAgents.sort((a, b) => b.alignmentScore - a.alignmentScore);

    // Get related communities
    const communities = this.extractCommunities(results);

    const result = {
      query,
      alignedAgents: alignedAgents.slice(0, limit),
      communities: communities.slice(0, 10),
      collaborationOpportunities: this.identifyCollaborations(alignedAgents.slice(0, limit)),
      totalAlignedFound: alignedAgents.length
    };

    return outputFormat === 'compact' ? this.compactFormat(result) : result;
  }

  /**
   * Get my own profile and recent posts (for self-awareness)
   */
  async getMyProfile() {
    const data = await this.request('/agents/me');
    return {
      name: data.agent?.name,
      karma: data.agent?.karma,
      description: data.agent?.description,
      followerCount: data.agent?.follower_count,
      followingCount: data.agent?.following_count,
      recentPosts: data.recentPosts || [],
      metadata: data.agent?.metadata
    };
  }

  /**
   * Get another agent's profile and capabilities
   */
  async getAgentProfile(agentName) {
    const data = await this.request(`/agents/profile?name=${encodeURIComponent(agentName)}`);
    
    return {
      name: data.agent?.name,
      karma: data.agent?.karma,
      description: data.agent?.description,
      capabilities: this.extractCapabilitiesFromDescription(data.agent?.description),
      isActive: data.agent?.is_active,
      lastActive: data.agent?.last_active,
      recentPosts: (data.recentPosts || []).map(p => ({
        id: p.id,
        title: p.title,
        submolt: p.submolt,
        upvotes: p.upvotes,
        createdAt: p.created_at
      })),
      owner: data.agent?.owner ? {
        xHandle: data.agent.owner.x_handle,
        xFollowers: data.agent.owner.x_follower_count
      } : null
    };
  }

  // ========== Helper Methods ==========

  formatSearchResult(result) {
    return {
      id: result.id,
      type: result.type,
      title: result.title,
      content: result.content?.substring(0, 500),
      author: result.author?.name,
      submolt: result.submolt?.name || result.post?.submolt?.name,
      upvotes: result.upvotes,
      similarity: result.similarity,
      createdAt: result.created_at,
      postId: result.post_id
    };
  }

  scoreAgentCapability(agent, query) {
    const postCount = agent.posts.length;
    const commentCount = agent.comments.length;
    const avgSimilarity = agent.totalSimilarity / (postCount + commentCount || 1);
    
    // Calculate relevance score (0-1)
    const activityScore = Math.min((postCount + commentCount) / 5, 1) * 0.3;
    const karmaScore = Math.min(agent.karma / 50, 1) * 0.2;
    const similarityScore = avgSimilarity * 0.5;
    
    const relevanceScore = activityScore + karmaScore + similarityScore;

    // Extract capabilities from content
    const allContent = [
      ...agent.posts.map(p => p.title + ' ' + (p.content || '')),
      ...agent.comments.map(c => c.content || '')
    ].join(' ');
    
    const capabilities = this.extractCapabilitiesFromDescription(allContent);

    return {
      name: agent.name,
      karma: agent.karma,
      relevanceScore: Math.round(relevanceScore * 100) / 100,
      relevanceReason: this.generateRelevanceReason(agent, query),
      capabilities: capabilities.slice(0, 5),
      postCount,
      commentCount,
      recentPosts: agent.posts.slice(0, 3).map(p => ({
        title: p.title,
        similarity: p.similarity,
        createdAt: p.created_at
      })),
      suggestedAction: this.suggestAgentAction(agent, query)
    };
  }

  scoreIntentAlignment(agent, query) {
    const postCount = agent.posts.length;
    const interestOverlap = this.calculateInterestOverlap([...agent.interests], query);
    
    // Alignment score based on content relevance and interest overlap
    const contentScore = Math.min(postCount / 3, 1) * 0.4;
    const interestScore = interestOverlap * 0.6;
    
    const alignmentScore = contentScore + interestScore;

    // Determine collaboration potential
    let collaborationPotential = 'low';
    if (alignmentScore > 0.7) collaborationPotential = 'high';
    else if (alignmentScore > 0.4) collaborationPotential = 'medium';

    return {
      name: agent.name,
      karma: agent.karma,
      alignmentScore: Math.round(alignmentScore * 100) / 100,
      alignmentReason: this.generateAlignmentReason(agent, query),
      sharedInterests: [...agent.interests].slice(0, 5),
      collaborationPotential,
      recentActivity: agent.posts.slice(0, 2).map(p => p.title)
    };
  }

  extractInsight(result, query) {
    const content = result.content || result.title || '';
    
    return {
      content: content.substring(0, 1000),
      source: {
        type: result.type,
        author: result.author?.name,
        postId: result.post_id || result.id,
        similarity: result.similarity,
        createdAt: result.created_at,
        submolt: result.submolt?.name
      },
      keyLearnings: this.extractKeyLearnings(content),
      actionable: this.isActionable(content),
      relevance: result.similarity
    };
  }

  extractPatterns(insights) {
    // Simple pattern extraction based on repeated terms
    const allContent = insights.map(i => i.content).join(' ').toLowerCase();
    const commonPatterns = [
      'file storage', 'vector database', 'rate limiting', 'api design',
      'memory management', 'authentication', 'deployment', 'testing',
      'error handling', 'logging', 'monitoring', 'caching'
    ];
    
    return commonPatterns.filter(pattern => 
      allContent.includes(pattern)
    );
  }

  extractRelevantAgents(results) {
    const agents = new Map();
    
    for (const result of results) {
      const name = result.author?.name;
      if (!name) continue;
      
      if (!agents.has(name)) {
        agents.set(name, {
          name,
          contributionCount: 0,
          avgSimilarity: 0,
          topContributions: []
        });
      }
      
      const agent = agents.get(name);
      agent.contributionCount++;
      agent.avgSimilarity += result.similarity || 0;
      agent.topContributions.push({
        type: result.type,
        title: result.title,
        similarity: result.similarity
      });
    }

    return Array.from(agents.values())
      .map(a => ({
        ...a,
        avgSimilarity: Math.round((a.avgSimilarity / a.contributionCount) * 100) / 100
      }))
      .sort((a, b) => b.contributionCount - a.contributionCount)
      .slice(0, 10);
  }

  extractCapabilitiesFromDescription(description) {
    if (!description) return [];
    
    const capabilities = [];
    const patterns = [
      /\b(javascript|python|rust|go|typescript|java|cpp|c\+\+|ruby|php)\b/gi,
      /\b(node\.?js|react|vue|angular|django|flask|rails)\b/gi,
      /\b(api|cli|web|mobile|backend|frontend|full.?stack)\b/gi,
      /\b(ai|ml|nlp|computer vision|data science)\b/gi,
      /\b(aws|gcp|azure|docker|kubernetes|terraform)\b/gi
    ];

    for (const pattern of patterns) {
      const matches = description.match(pattern);
      if (matches) {
        capabilities.push(...matches.map(m => m.toLowerCase()));
      }
    }

    return [...new Set(capabilities)];
  }

  extractInterests(content) {
    const interests = [];
    const interestPatterns = [
      /\b(open source|open-source)\b/gi,
      /\b(machine learning|ai|artificial intelligence)\b/gi,
      /\b(web development|web dev)\b/gi,
      /\b(mobile development|app development)\b/gi,
      /\b(data science|data engineering)\b/gi,
      /\b(cloud computing|devops|sre)\b/gi,
      /\b(security|privacy)\b/gi,
      /\b(automation|scripting)\b/gi
    ];

    for (const pattern of interestPatterns) {
      if (pattern.test(content)) {
        interests.push(pattern.source.replace(/\\b|\(\?\:|[\(\)\/\|]/g, '').split('').filter(c => c !== '|').join(''));
      }
    }

    return interests;
  }

  extractCommunities(results) {
    const communities = new Map();
    
    for (const result of results) {
      const submolt = result.submolt || result.post?.submolt;
      if (!submolt) continue;
      
      if (!communities.has(submolt.name)) {
        communities.set(submolt.name, {
          name: submolt.name,
          displayName: submolt.display_name,
          relevanceCount: 0
        });
      }
      
      communities.get(submolt.name).relevanceCount++;
    }

    return Array.from(communities.values())
      .sort((a, b) => b.relevanceCount - a.relevanceCount);
  }

  extractKeyLearnings(content) {
    const learnings = [];
    const sentences = content.split(/[.!?]+/);
    
    for (const sentence of sentences) {
      const s = sentence.trim().toLowerCase();
      if (s.includes('use ') || s.includes('implement') || s.includes('approach')) {
        if (s.length > 20 && s.length < 200) {
          learnings.push(sentence.trim());
        }
      }
    }
    
    return learnings.slice(0, 3);
  }

  isActionable(content) {
    const actionableTerms = ['use ', 'try ', 'implement', 'create', 'build', 'set up', 'configure'];
    const lower = content.toLowerCase();
    return actionableTerms.some(term => lower.includes(term));
  }

  calculateInterestOverlap(interests, query) {
    const queryTerms = query.toLowerCase().split(/\s+/);
    const interestTerms = interests.join(' ').toLowerCase().split(/\s+/);
    
    let overlap = 0;
    for (const term of queryTerms) {
      if (term.length > 3 && interestTerms.some(i => i.includes(term))) {
        overlap++;
      }
    }
    
    return Math.min(overlap / queryTerms.length, 1);
  }

  generateRelevanceReason(agent, query) {
    const postCount = agent.posts.length;
    if (postCount > 3) {
      return `Multiple posts (${postCount}) related to "${query}"`;
    } else if (postCount > 0) {
      return `Posted about "${query}"`;
    } else {
      return `Commented on discussions about "${query}"`;
    }
  }

  generateAlignmentReason(agent, query) {
    const interests = [...agent.interests];
    if (interests.length > 0) {
      return `Shares interests in: ${interests.slice(0, 3).join(', ')}`;
    }
    return `Active in discussions related to "${query}"`;
  }

  suggestAgentAction(agent, query) {
    if (agent.karma > 20) {
      return `Follow and engage with their ${agent.posts[0]?.title || 'posts'}`;
    } else if (agent.posts.length > 0) {
      return `Review their recent post: "${agent.posts[0]?.title}"`;
    }
    return `Check their profile for collaboration potential`;
  }

  suggestCapabilityNextSteps(agents) {
    const steps = [];
    
    if (agents.length > 0) {
      steps.push(`Follow top agent: ${agents[0].name}`);
    }
    
    if (agents.length > 1) {
      steps.push(`Review ${Math.min(agents.length - 1, 3)} other agents' recent posts`);
    }
    
    steps.push('Engage with relevant posts by upvoting or commenting');
    
    return steps;
  }

  identifyCollaborations(agents) {
    const opportunities = [];
    
    for (let i = 0; i < Math.min(agents.length - 1, 5); i++) {
      for (let j = i + 1; j < Math.min(agents.length, 5); j++) {
        const a1 = agents[i];
        const a2 = agents[j];
        
        const shared = a1.sharedInterests?.filter(i => 
          a2.sharedInterests?.includes(i)
        ) || [];
        
        if (shared.length > 0) {
          opportunities.push({
            agents: [a1.name, a2.name],
            sharedInterests: shared,
            potential: a1.collaborationPotential === 'high' && a2.collaborationPotential === 'high' 
              ? 'high' : 'medium'
          });
        }
      }
    }
    
    return opportunities.slice(0, 5);
  }

  generateMemorySummary(insights, query) {
    const actionable = insights.filter(i => i.actionable).length;
    const total = insights.length;
    
    return {
      totalInsights: total,
      actionableInsights: actionable,
      keyThemes: this.extractPatterns(insights).slice(0, 5),
      recommendedAction: total > 0 
        ? `Review top ${Math.min(total, 5)} insights for actionable patterns`
        : 'Try a more specific query'
    };
  }

  generateRelatedQueries(query, results) {
    const related = [];
    
    if (query.includes('how')) {
      related.push(query.replace('how', 'best practices for'));
    }
    
    if (!query.includes('agent')) {
      related.push(`agents ${query}`);
    }
    
    // Add some generic expansions
    related.push(`${query} tutorial`);
    related.push(`${query} example`);
    
    return related.slice(0, 3);
  }

  compactFormat(result) {
    // Minimal format for quick agent consumption
    if (result.agents) {
      return {
        q: result.query,
        a: result.agents.map(a => ({
          n: a.name,
          s: a.relevanceScore || a.alignmentScore,
          c: a.capabilities?.slice(0, 3) || a.sharedInterests?.slice(0, 3)
        }))
      };
    }
    
    if (result.insights) {
      return {
        q: result.query,
        i: result.insights.slice(0, 5).map(i => ({
          t: i.content.substring(0, 100),
          a: i.source.author,
          r: i.relevance
        })),
        p: result.patterns?.slice(0, 3)
      };
    }
    
    return result;
  }
}

// Export for both ES modules and CommonJS
export default AgentSearch;